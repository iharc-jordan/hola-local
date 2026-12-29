import Foundation

@main
struct MarketChecks {
    static func main() throws {
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        let data = try Data(contentsOf: root.appendingPathComponent("web/demo.json"))
        let config = try JSONDecoder().decode(Configuration.self, from: Data(contentsOf: root.appendingPathComponent("web/config.json")))
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let samples = try Stand.examples(data, reference: now)
        precondition(samples.count == 4)
        precondition(Set(samples.map(\.id)).count == 4)
        let taco = samples[0], corn = samples[1], ice = samples[2], wash = samples[3]
        precondition(taco.matches("piña") && taco.matches("Pina") && taco.matches("tacos pork"))
        precondition(corn.matches("calabaza") && corn.matches("squash"))
        precondition(wash.matches("laundry") && wash.laundry)
        precondition(samples.allSatisfy { $0.messageURL("test", at: now, online: true) == nil && $0.mapURL(at: now, online: true) == nil })
        var picks = Picks()
        picks.budget = Budget()
        let two = picks.results(in: samples, at: now, online: true)
        precondition(two.map(\.id) == [taco.id, corn.id])
        precondition(picks.next(to: taco, in: samples, at: now, online: true)?.id == corn.id)
        picks.budget?.pesos = 149
        precondition(picks.results(in: samples, at: now, online: true).isEmpty)
        picks.budget?.pesos = 150
        precondition(picks.results(in: samples, at: now, online: true).map(\.id) == [taco.id])
        precondition(ice.state(at: now, online: true) == .soldOut)
        precondition(taco.state(at: taco.until!, online: true) == .unknown)
        precondition(!corn.serves(corn.items[2], at: now, online: true))
        precondition(corn.serves(corn.items[2], at: corn.until!, online: true))
        let cart = Ticket(taco, amounts: ["pastor":2,"jamaica":2], now: now, online: true)
        precondition(cart.total == 200 && cart.count == 4 && cart.ready)
        let order = cart.text(name: taco.name, example: true, service: false, takeaway: true, notes: [])
        precondition(order.contains("EJEMPLO") && order.contains("para llevar") && order.contains("$200 MXN"))
        for wrong in [["pastor":-1],["pastor":25],["pastor":2,"retired":1]] {
            precondition(!Ticket(taco, amounts: wrong, now: now, online: true).ready)
        }
        precondition(!Ticket(corn, amounts: ["champi":1], now: now, online: true).ready)
        let deepLink = config.link(english:true,stand:taco)
        precondition(deepLink.absoluteString.contains("demo=1") && deepLink.absoluteString.contains("stand=demo-sol"))
        let format = ISO8601DateFormatter()
        format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        var raw = try JSONSerialization.jsonObject(with: data) as! [[String: Any]]
        raw[0]["id"] = "test-stand"
        raw[0]["verifiedAt"] = format.string(from: now.addingTimeInterval(-3600))
        raw[0]["updatedAt"] = format.string(from: now)
        raw[0]["until"] = format.string(from: now.addingTimeInterval(900))
        raw[0]["whatsapp"] = "10000000000"
        raw[0]["mapsUrl"] = "https://maps.apple.com/?q=test"
        let payload = try JSONSerialization.data(withJSONObject: raw)
        let released = try Stand.released(payload, at: now)
        precondition(released.count == 1)
        let live = released[0]
        precondition(live.state(at: now, online: false) == .unknown)
        precondition(live.state(at: now, online: true) == .open)
        precondition(live.mapURL(at: now, online: true) != nil)
        precondition(live.mapURL(at: now, online: false) == nil)
        precondition(live.messageURL("1+1 & 2",at:now,online:true)?.absoluteString.contains("1%2B1%20%26%202") == true)
        precondition(live.messageURL("anything",at:now,online:false) == nil)
        let expired = try Stand.released(payload, at: now.addingTimeInterval(30 * 86400))
        precondition(expired.isEmpty)
        raw[0]["mapsUrl"] = "https://maps.apple.com.example.org/?q=test"
        let foreign = try Stand.released(JSONSerialization.data(withJSONObject: raw), at: now)[0]
        precondition(foreign.mapURL(at:now,online:true) == nil)
        print("PASS — bilingual search, status and price edges, saved item changes, totals, handoff, links, expiration and example isolation")
    }
}
