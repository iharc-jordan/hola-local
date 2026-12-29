import Foundation

struct DeskBusiness: Codable, Identifiable {
    let id, name, art, state, version: String
    let expiresAt: Date
    let allowAssist: Bool?
}
struct DeskTicket: Codable, Identifiable {
    let id, login, purpose, version: String
    let expired: Bool?
    let profile: SetupProfile
    let ends: Date
}
struct DeskDraft: Codable {
    let profile: SetupProfile
    let version: String
    let updated: Date
}

// Private replies are decoded separately from the public stand feed. Only
// the session goes into Keychain. No password, PIN, handoff, recovery code,
// transaction history or unreleased listing is ever written to preferences.
struct DeskSnapshot: Decodable {
    let login, role: String
    let practice: Bool
    let hasSponsor: Bool?
    let allowAssist: Bool?
    let pending: [DeskTicket]?
    let businesses: [DeskBusiness]?
    let draft: DeskDraft?
    let token, pin, version, id, purpose, state, recovery: String?
    let ends, expiresAt, verifiedAt: Date?
    let profile: SetupProfile?
    let stand: Stand?
    let book: SalesBook?
    let week: SalesWeek?
    let channels: OrderChannels?

    static func decode(_ raw: [String:Any]) throws -> DeskSnapshot {
        var json = raw
        if json["login"] == nil { json["login"] = "" }
        if json["role"] == nil { json["role"] = "" }
        if json["practice"] == nil { json["practice"] = false }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { input in
            let source = try input.singleValueContainer()
            let value = try source.decode(String.self)
            let fractional = ISO8601DateFormatter()
            fractional.formatOptions = [.withInternetDateTime,.withFractionalSeconds]
            if let date = fractional.date(from:value) { return date }
            if let date = ISO8601DateFormatter().date(from: value) { return date }
            throw DecodingError.dataCorruptedError(in: source, debugDescription: "Invalid time")
        }
        return try decoder.decode(DeskSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    }
}

// These are calendar days in Playa, independently of when a shift was opened.
// Money is in MXN centavos, including sales on historical item snapshots.
struct SalesWeek: Codable {
    struct Day: Codable {
        let day: String
        let sales, expenses, saleCount, expenseCount: Int
    }

    struct Item: Codable {
        let item, name: String
        let quantity, sales: Int
    }

    let from, through: String
    let sales, expenses, saleCount, expenseCount: Int
    let byMethod: [String: SalesTotals]
    let days: [Day]
    let items: [Item]

    var average: Int? { SalesMoney.average(sales, count: saleCount) }
    var peak: Int { days.reduce(0) { max($0, $1.sales, $1.expenses) } }

    static func date(_ key: String) -> Date? {
        let parts = key.split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 3, let year = Int(parts[0]), let month = Int(parts[1]),
              let day = Int(parts[2]), (1...9999).contains(year), (1...12).contains(month),
              (1...31).contains(day) else { return nil }
        let values = DateComponents(year: year, month: month, day: day, hour: 12)
        guard let result = SpecialHours.calendar.date(from: values), SpecialHours.date(result) == key
        else { return nil }
        return result
    }

    // Compare totals without summing unchecked amounts or imposing the
    // per-entry limit on the whole week's sales.
    private func reconciles(_ amounts: [Int], with total: Int, partial: Bool = false) -> Bool {
        var remaining = total
        for amount in amounts {
            guard amount >= 0, amount <= remaining else { return false }
            remaining -= amount
        }
        return partial || remaining == 0
    }

    // Never fill gaps in a partial report with invented zeroes.
    var complete: Bool {
        let methods = SalesCopy.methods.compactMap { byMethod[$0] }
        guard let first = Self.date(from), days.count == 7, days.last?.day == through,
              methods.count == SalesCopy.methods.count, items.count <= 5,
              reconciles(days.map(\.sales), with: sales),
              reconciles(days.map(\.expenses), with: expenses),
              reconciles(days.map(\.saleCount), with: saleCount),
              reconciles(days.map(\.expenseCount), with: expenseCount),
              reconciles(methods.map(\.sales), with: sales),
              reconciles(methods.map(\.expenses), with: expenses),
              reconciles(items.map(\.sales), with: sales, partial: true) else { return false }
        for item in items {
            guard !item.item.isEmpty, !item.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  item.quantity > 0, item.sales > 0 else { return false }
        }
        return days.enumerated().allSatisfy { index, row in
            SpecialHours.date(first, offset: index) == row.day &&
                (row.sales == 0) == (row.saleCount == 0) &&
                (row.expenses == 0) == (row.expenseCount == 0)
        }
    }
}
