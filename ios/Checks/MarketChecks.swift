import Foundation

@main
struct MarketChecks {
    static func main() throws {
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        let data = try Data(contentsOf: root.appendingPathComponent("web/demo.json"))
        let config = try JSONDecoder().decode(Configuration.self, from: Data(contentsOf: root.appendingPathComponent("web/config.json")))
        precondition(WholePesos.parse(" 75 ") == 75)
        for invalid in ["100000", "-20", "23.00", "23,2", "20 MXN", "", "0", "+4", "0 9", "12\n3"] {
            precondition(WholePesos.parse(invalid) == nil)
        }
        precondition(config.link(english: true, counter: true).absoluteString.hasSuffix("/?lang=en&counter=1"))
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let samples = try Stand.examples(data, reference: now)
        precondition(samples.count == 4)
        var setup = SetupProfile.from(samples[0])
        setup.id = "local-123456789abc"
        precondition(setup.ready && !SetupProfile.blank().ready)
        let copy = try JSONDecoder().decode(SetupProfile.self, from: JSONEncoder().encode(setup))
        precondition(copy == setup)
        precondition(SalesMoney.parse("16,75") == 1675)
        precondition(SalesMoney.parse("25.009") == nil)
        precondition(SalesMoney.decimal(-107) == "-1.07")
        let delivery = "https://www.ubereats.com/mx/store/example/RestaurantIDExample_78"
        precondition(OrderChannels.clean(delivery + "?pl=drop-this#test",uber:true)?.absoluteString == delivery)
        precondition(OrderChannels.clean("https://www.ubereats.com.example.org/mx/store/example/RestaurantIDExample_78",uber:true) == nil)
        precondition(OrderChannels.clean("https://www.rappi.com.mx/restaurantes/123456-example",uber:false) != nil)
        precondition(config.manage(english:false).absoluteString.hasSuffix("/manage.html?lang=es"))
        precondition(Set(samples.map(\.id)).count == 4)
        let taco = samples[0], corn = samples[1], ice = samples[2], wash = samples[3]
        precondition(taco.matches("piña") && taco.matches("Pina") && taco.matches("tacos pork"))
        precondition(corn.matches("calabaza") && corn.matches("squash"))
        precondition(wash.matches("laundry") && wash.laundry)
        precondition(samples.allSatisfy { $0.messageURL("test", at: now, online: true) == nil && $0.mapURL(at: now, online: true) == nil })
        let dinner = Budget(people: 2, pesos: 175)
        precondition(dinner.option(at:corn,query:"mushroom quesadillas",now:now,online:true) == nil)
        precondition(dinner.option(at:corn,query:"quesadillas de tinga",now:now,online:true) == nil)
        precondition(dinner.option(at:corn,query:"Milpa Violeta",now:now,online:true)?.id == "flor")
        precondition(corn.displayItem(search:"tinga de pollo",at:now,online:true)?.id == "tinga")
        precondition(taco.displayItem(search:"agua de jamaica",at:now,online:true,forCard:true)?.id == "jamaica")
        precondition(corn.displayItem(search:"mushroom quesadillas",at:now,online:true,forCard:true)?.id == "champi")
        var empty = corn
        empty.unavailable = empty.items.map(\.id)
        precondition(empty.state(at:now,online:true) == .soldOut && empty.state(at:empty.until!,online:true) == .unknown)
        let line = OrderLine(id: UUID().uuidString, spanish:"Taco", quantity:2, price:35)
        let personal = CounterOrder(id:UUID(), name:"Esquina",date:now,lines:[line],requests:["Sin cebolla, por favor."])
        let stored = try JSONEncoder().encode([personal,personal])
        precondition(CounterOrder.stored(stored) == [personal])
        precondition(CounterOrder.stored(Data("invalid".utf8)).isEmpty)
        precondition(personal.reviewed(["38"])?.total == 76 && personal.lines[0].price == 35)
        precondition(personal.reviewed(["-35"]) == nil && personal.reviewed([]) == nil)
        let badLine = OrderLine(id:"demo-sol",spanish:"Taco",quantity:2,price:35)
        precondition(!CounterOrder(id:UUID(),name:"Not a listing",date:now,lines:[badLine],requests:[]).valid)
        let privateKeys = try JSONSerialization.jsonObject(with:stored) as! [[String:Any]]
        precondition(Set(privateKeys[0].keys) == Set(["id","name","date","lines","requests"]))
        precondition(config.menuTool(english: false).absoluteString.hasSuffix("/menu.html?lang=es"))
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
        let oneAM = ISO8601DateFormatter().date(from: "2026-12-30T06:00:00Z")!
        let overnight = SpecialHours(day:"2026-12-29",mode:"hours",opens:"18:00",closes:"01:00")
        let closed = SpecialHours(day:"2026-12-30",mode:"closed",opens:nil,closes:nil)
        precondition(SpecialHours.date(oneAM,offset:1) == "2026-12-31" && SpecialHours.clock(oneAM) == "01:00")
        precondition(overnight.active(at:oneAM.addingTimeInterval(-1)) && !overnight.active(at:oneAM))
        var changed = taco
        changed.specialHours = [overnight,closed]
        changed.until = nil
        precondition(changed.state(at:oneAM.addingTimeInterval(-1),online:true) == .unknown)
        precondition(changed.state(at:oneAM,online:true) == .scheduledClosed)
        precondition(changed.meals(at:oneAM,online:true).isEmpty)
        changed.updatedAt = oneAM; changed.until = oneAM.addingTimeInterval(600)
        precondition(changed.state(at:oneAM,online:true) == .open)
        precondition(changed.state(at:oneAM.addingTimeInterval(600),online:true) == .scheduledClosed)
        precondition(changed.schedule(at:oneAM.addingTimeInterval(86400)).isEmpty)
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
        raw[0]["id"] = "second"
        let peer = try Stand.released(JSONSerialization.data(withJSONObject:raw),at:now)[0]
        let spot = Picks()
        let tomorrow = now.addingTimeInterval(86400)
        let a = spot.results(in:[live,peer],at:now,online:true)
        let b = spot.results(in:[live,peer],at:tomorrow,online:true)
        precondition(a.count == 2 && b.map(\.id) == a.reversed().map(\.id))
        let expired = try Stand.released(payload, at: now.addingTimeInterval(30 * 86400))
        precondition(expired.isEmpty)
        raw[0]["mapsUrl"] = "https://maps.apple.com.example.org/?q=test"
        let foreign = try Stand.released(JSONSerialization.data(withJSONObject: raw), at: now)[0]
        precondition(foreign.mapURL(at:now,online:true) == nil)
        print("PASS — bilingual search, status and price edges, saved item changes, totals, handoff, links, expiration and example isolation")
    }
}
