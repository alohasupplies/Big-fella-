import Foundation
import HealthKit
import React
import WatchConnectivity

@objc(TreadmillWatchBridge)
final class TreadmillWatchBridge: NSObject, RCTBridgeModule {
  @objc static func moduleName() -> String! { "TreadmillWatchBridge" }
  static func requiresMainQueueSetup() -> Bool { false }

  @objc static func configure() {
    if #available(iOS 17.0, *) { _ = TreadmillWatchConnection.shared }
  }

  @objc(snapshot:resolver:rejecter:)
  func snapshot(_ runId: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      if #available(iOS 17.0, *) { resolve(TreadmillWatchConnection.shared.snapshot(runId)) }
      else { resolve(["status": "unavailable"]) }
    }
  }

  @objc(connect:resolver:rejecter:)
  func connect(_ runId: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      if #available(iOS 17.0, *) { TreadmillWatchConnection.shared.connect(runId) { resolve($0) } }
      else { resolve(false) }
    }
  }

  @objc(setPaused:paused:)
  func setPaused(_ runId: String, paused: Bool) {
    DispatchQueue.main.async {
      if #available(iOS 17.0, *) { TreadmillWatchConnection.shared.setPaused(runId, paused: paused) }
    }
  }

  @objc(stop)
  func stop() {
    DispatchQueue.main.async {
      if #available(iOS 17.0, *) { TreadmillWatchConnection.shared.stop() }
    }
  }
}

@available(iOS 17.0, *)
private final class TreadmillWatchConnection: NSObject, HKWorkoutSessionDelegate, WCSessionDelegate {
  static let shared = TreadmillWatchConnection()
  private let health = HKHealthStore()
  private let defaults = UserDefaults.standard
  private let key = "TreadmillWatchConnection"
  private var session: HKWorkoutSession?
  private var sample: TreadmillWatchSample?
  private var activityUpdate = Date.distantPast

  private var request: [String: Any]? {
    get { defaults.dictionary(forKey: key) }
    set { defaults.set(newValue, forKey: key) }
  }

  private override init() {
    super.init()
    health.workoutSessionMirroringStartHandler = { [weak self] session in
      DispatchQueue.main.async { self?.attach(session) }
    }
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  private var availability: String {
    guard HKHealthStore.isHealthDataAvailable(), WCSession.isSupported() else { return "unavailable" }
    let watch = WCSession.default
    guard watch.activationState == .activated, watch.isPaired else { return "unavailable" }
    return watch.isWatchAppInstalled ? "ready" : "install"
  }

  func snapshot(_ runId: String) -> [String: Any] {
    guard !runId.isEmpty, request?["id"] as? String == runId else { return ["status": availability] }
    var result: [String: Any] = [:]
    if let sample, session != nil, Date().timeIntervalSince(sample.sentAt) < 25 {
      result["status"] = "connected"
      result["distanceMeters"] = sample.distanceMeters
      result["heartRate"] = sample.heartRate
      result["cadence"] = sample.cadence
    } else if let date = request?["requestedAt"] as? Date, Date().timeIntervalSince(date) < 30 {
      result["status"] = "connecting"
    } else {
      result["status"] = "disconnected"
    }
    return result
  }

  func connect(_ runId: String, completion: @escaping (Bool) -> Void) {
    guard availability == "ready", !runId.isEmpty else { completion(false); return }
    if request?["id"] as? String == runId { completion(true); return }
    stop()
    let requestedAt = Date()
    request = ["id": runId, "requestedAt": requestedAt, "paused": false]
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = .running
    configuration.locationType = .indoor
    health.startWatchApp(with: configuration) { [weak self] success, _ in
      DispatchQueue.main.async {
        if !success, self?.request?["requestedAt"] as? Date == requestedAt { self?.stop() }
        completion(success)
      }
    }
  }

  private func attach(_ session: HKWorkoutSession) {
    guard session.workoutConfiguration.activityType == .running, session.workoutConfiguration.locationType == .indoor else { return }
    self.session = session
    sample = nil
    session.delegate = self
    if request == nil {
      // This can be a reconnect after the phone already saved or discarded.
      session.end()
      self.session = nil
    }
  }

  func setPaused(_ runId: String, paused: Bool) {
    guard var request, request["id"] as? String == runId else { return }
    request["paused"] = paused
    self.request = request
    if sample != nil { applyDesiredState() }
  }

  private func applyDesiredState() {
    if request?["paused"] as? Bool == true, session?.state == .running { session?.pause() }
    if request?["paused"] as? Bool == false, session?.state == .paused { session?.resume() }
  }

  func stop() {
    request = nil
    session?.end()
    session = nil
    sample = nil
    activityUpdate = .distantPast
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
    DispatchQueue.main.async {
      guard self.session === workoutSession, let request = self.request,
            let requestedAt = request["requestedAt"] as? Date,
            let runId = request["id"] as? String else { return }
      let decoder = JSONDecoder()
      for packet in data {
        guard let incoming = try? decoder.decode(TreadmillWatchSample.self, from: packet),
              incoming.startedAt >= requestedAt.addingTimeInterval(-2),
              abs(incoming.sentAt.timeIntervalSinceNow) < 25,
              incoming.sentAt > (self.sample?.sentAt ?? .distantPast) else { continue }
        self.sample = incoming
      }
      guard let sample = self.sample else {
        // A late reconnect from an earlier run is never used as this run's source.
        if let start = workoutSession.startDate, start < requestedAt.addingTimeInterval(-2) { workoutSession.end() }
        return
      }
      self.applyDesiredState()
      if Date().timeIntervalSince(self.activityUpdate) >= 7, let startedAt = Double(runId) {
        self.activityUpdate = Date()
        RunLiveActivity.showWatchSample(sample, runStartedAt: startedAt)
      }
    }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
    DispatchQueue.main.async {
      guard self.session === workoutSession else { return }
      self.session = nil
      self.sample = nil
    }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
    if toState == .ended || toState == .stopped {
      self.workoutSession(workoutSession, didDisconnectFromRemoteDeviceWithError: nil)
    } else {
      DispatchQueue.main.async {
        if self.session === workoutSession, self.sample != nil { self.applyDesiredState() }
      }
    }
  }
  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    self.workoutSession(workoutSession, didDisconnectFromRemoteDeviceWithError: error)
  }
  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
