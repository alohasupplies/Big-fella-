import CoreMotion
import HealthKit
import SwiftUI
import WatchKit

@main
struct ForgeWatchApp: App {
  @WKApplicationDelegateAdaptor(WorkoutDelegate.self) private var delegate
  @ObservedObject private var workout = TreadmillWorkout.shared

  var body: some Scene {
    WindowGroup {
      ScrollView {
        VStack(alignment: .leading, spacing: 8) {
          Label("TREADMILL", systemImage: "figure.run").font(.caption.bold()).foregroundStyle(.red)
          if workout.active {
            if let meters = workout.distance {
              Text(String(format: "%.2f %@", meters / (Locale.current.measurementSystem == .metric ? 1000 : 1609.344),
                          Locale.current.measurementSystem == .metric ? "km" : "mi"))
                .font(.title2.bold()).monospacedDigit()
              Text("Watch estimate").font(.caption2).foregroundStyle(.secondary)
            }
            HStack {
              if let bpm = workout.heartRate { Label("\(Int(bpm.rounded())) BPM", systemImage: "heart.fill") }
              if let spm = workout.cadence { Text("\(Int(spm.rounded())) SPM") }
            }.font(.caption2.bold()).monospacedDigit()
            Button("End Watch tracking", role: .destructive) { workout.end() }.font(.caption2)
          }
          Text(workout.message).font(.caption2).foregroundStyle(.secondary)
        }.frame(maxWidth: .infinity, alignment: .leading)
      }
    }
  }
}

final class WorkoutDelegate: NSObject, WKApplicationDelegate {
  func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
    DispatchQueue.main.async { TreadmillWorkout.shared.start(workoutConfiguration) }
  }

  func handleActiveWorkoutRecovery() {
    DispatchQueue.main.async { TreadmillWorkout.shared.recover() }
  }
}

private final class TreadmillWorkout: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  static let shared = TreadmillWorkout()
  private let health = HKHealthStore()
  private let distanceType = HKQuantityType(.distanceWalkingRunning)
  private let heartType = HKQuantityType(.heartRate)
  private let pedometer = CMPedometer()
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private var timer: Timer?
  private var launching = false
  private var mirroring = false
  private var lastSend = Date.distantPast
  private var cadenceAt = Date.distantPast
  private var motionGeneration = UUID()
  @Published private(set) var active = false
  @Published private(set) var message = "On your iPhone, choose Treadmill, then Start with Apple Watch."
  @Published private(set) var distance: Double?
  @Published private(set) var heartRate: Double?
  @Published private(set) var cadence: Double?

  func start(_ configuration: HKWorkoutConfiguration) {
    guard configuration.activityType == .running, configuration.locationType == .indoor, !launching else { return }
    if session != nil { publish(force: true); return }
    launching = true
    message = "Connecting to Forge on iPhone…"
    health.requestAuthorization(toShare: [HKObjectType.workoutType()], read: [distanceType, heartType]) { granted, _ in
      DispatchQueue.main.async {
        self.launching = false
        guard granted, self.health.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
          self.message = "Allow Workouts access on your Watch to connect. Your iPhone timer still works."
          return
        }
        do {
          let session = try HKWorkoutSession(healthStore: self.health, configuration: configuration)
          let builder = session.associatedWorkoutBuilder()
          builder.dataSource = HKLiveWorkoutDataSource(healthStore: self.health, workoutConfiguration: configuration)
          self.bind(session, builder: builder)
          let now = Date()
          session.startActivity(with: now)
          builder.beginCollection(withStart: now) { ok, _ in
            DispatchQueue.main.async {
              guard self.session === session else { return }
              if ok { self.mirror(session) }
              else { self.end("Couldn’t start Watch tracking. Continue on your iPhone.") }
            }
          }
        } catch { self.message = "Couldn’t start Watch tracking. Continue on your iPhone." }
      }
    }
  }

  func recover() {
    health.recoverActiveWorkoutSession { recovered, _ in
      DispatchQueue.main.async {
        guard self.session == nil, let recovered else { return }
        self.bind(recovered, builder: recovered.associatedWorkoutBuilder())
        if recovered.state == .running { self.startCadence() }
        self.mirror(recovered)
      }
    }
  }

  private func bind(_ session: HKWorkoutSession, builder: HKLiveWorkoutBuilder) {
    self.session = session
    self.builder = builder
    session.delegate = self
    builder.delegate = self
    active = true
  }

  private func mirror(_ session: HKWorkoutSession) {
    session.startMirroringToCompanionDevice { ok, _ in
      DispatchQueue.main.async {
        guard self.session === session else { return }
        guard ok else { self.end("Couldn’t connect. Continue on your iPhone."); return }
        self.mirroring = true
        self.message = "Pause, resume, and save on your iPhone."
        self.timer?.invalidate()
        self.timer = Timer.scheduledTimer(withTimeInterval: 8, repeats: true) { [weak self] _ in self?.publish() }
        self.publish(force: true)
      }
    }
  }

  private func startCadence() {
    guard CMPedometer.isCadenceAvailable() else { return }
    let generation = UUID()
    motionGeneration = generation
    pedometer.startUpdates(from: Date()) { [weak self] result, _ in
      DispatchQueue.main.async {
        guard let self, self.motionGeneration == generation, self.session?.state == .running,
              let result, let stepsPerSecond = result.currentCadence?.doubleValue, stepsPerSecond > 0 else { return }
        self.cadence = stepsPerSecond * 60
        self.cadenceAt = result.endDate
        self.publish()
      }
    }
  }

  private func stopCadence() {
    pedometer.stopUpdates()
    motionGeneration = UUID()
    cadenceAt = .distantPast
    cadence = nil
  }

  private func publish(force: Bool = false) {
    guard let session, let start = session.startDate, let builder,
          session.state == .running || session.state == .paused else { return }
    let now = Date()
    let measured = builder.statistics(for: distanceType)?.sumQuantity()?.doubleValue(for: .meter())
    distance = measured.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
    let hr = builder.statistics(for: heartType)
    heartRate = hr.flatMap { stats in
      guard session.state == .running, let at = stats.mostRecentQuantityDateInterval()?.end, now.timeIntervalSince(at) < 20,
            let bpm = stats.mostRecentQuantity()?.doubleValue(for: .count().unitDivided(by: .minute())), bpm.isFinite, bpm > 0 else { return nil }
      return bpm
    }
    if now.timeIntervalSince(cadenceAt) >= 20 { cadence = nil }
    guard mirroring, force || now.timeIntervalSince(lastSend) >= 5 else { return }
    lastSend = now
    let sample = TreadmillWatchSample(startedAt: start, sentAt: now, distanceMeters: distance, heartRate: heartRate, cadence: cadence)
    if let packet = try? JSONEncoder().encode(sample) { session.sendToRemoteWorkoutSession(data: packet) { _, _ in } }
  }

  func end(_ reason: String = "Watch tracking ended. Finish and save on your iPhone.") {
    let current = session
    session = nil
    current?.end()
    timer?.invalidate()
    timer = nil
    stopCadence()
    // The phone saves one workout using the runner's confirmed distance.
    builder?.discardWorkout()
    builder = nil
    distance = nil
    heartRate = nil
    mirroring = false
    lastSend = .distantPast
    active = false
    message = reason
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
    DispatchQueue.main.async {
      guard self.session === workoutSession else { return }
      switch toState {
      case .running: self.startCadence(); self.publish(force: true)
      case .paused: self.stopCadence(); self.publish(force: true)
      case .ended, .stopped: self.end()
      default: break
      }
    }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    DispatchQueue.main.async {
      guard self.session === workoutSession else { return }
      self.end("Watch tracking stopped. Your iPhone timer still works.")
    }
  }

  func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
  func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
    DispatchQueue.main.async { if self.builder === workoutBuilder { self.publish() } }
  }
}
