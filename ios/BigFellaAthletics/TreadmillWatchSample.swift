import Foundation

// Sent only between this app's paired workout sessions.
struct TreadmillWatchSample: Codable {
  let startedAt: Date
  let sentAt: Date
  let distanceMeters: Double?
  let heartRate: Double?
  let cadence: Double?
}
