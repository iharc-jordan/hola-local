#if DEBUG && targetEnvironment(simulator)
import Foundation

// Offline, fictional UI fixtures. This type isn't part of device builds.
// The real service contract is exercised separately against Auth and Postgres.
@MainActor
final class DeskSimulation {
    private let scene = ProcessInfo.processInfo.environment["HOLA_SCENE"] ?? ""
    var enabled: Bool { !scene.isEmpty }
    lazy var signedIn = scene.contains("merchant-owner") || scene.contains("merchant-organizer")
    private var owner: Stand?
    private var draft: [String:Any]?
    private var pending: [[String:Any]] = []
    private var version = UUID().uuidString.lowercased()
    private let f = ISO8601DateFormatter()
    private var current: [String:Any]?
    private var assistanceEnabled = false

    private func value<T:Encodable>(_ item:T) throws -> Any {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return try JSONSerialization.jsonObject(with:encoder.encode(item))
    }

    func request(_ input:[String:Any], market:MarketStore) throws -> DeskSnapshot {
        let command = input["action"] as? String
        let practice: [String:Any] = ["login":"test-organizer","role":"organizer","practice":true]
        if command=="logout" { signedIn=false; return try .decode([:]) }
        if command=="activate" {
            signedIn=true
            var signed=practice
            signed["recovery"]=String(repeating:"e",count:40)
            return try .decode(signed)
        }
        if command=="login" { signedIn=true; return try .decode(practice) }
        guard signedIn else { throw DeskFailure(code:"session",en:market.en) }
        let stamp = f.string(from:Date())
        if scene.contains("merchant-owner") {
            if owner==nil {
                var example = try JSONSerialization.jsonObject(with: JSONEncoder().encode(market.samples[0])) as! [String:Any]
                example["id"]="local-simulator"
                example["verifiedAt"]=stamp
                example["status"]="unknown"
                example.removeValue(forKey:"updatedAt")
                example.removeValue(forKey:"until")
                example["unavailable"]=[String]()
                let decoder = JSONDecoder()
                decoder.dateDecodingStrategy = .iso8601
                owner=try decoder.decode(Stand.self,from:JSONSerialization.data(withJSONObject:example))
            }
            guard var stand=owner else { throw DeskFailure(code:"invalid",en:market.en) }
            if command=="assistance", let value=input["allowAssist"] as? Bool {
                assistanceEnabled=value
            }
            if command=="book" { return try shift(input,stamp:stamp) }
            if command=="trial" {
                return try .decode(["id":stand.id, "ends":f.string(from:Date().addingTimeInterval(1200)),
                                    "token":String(repeating:"a",count:40)])
            }
            if command=="endTrial" { return try .decode(["ok":true]) }
            if command=="status",let raw=input["status"] as? String,let status=Opening(rawValue:raw) {
                stand.status=status
                stand.updatedAt=Date()
                stand.until=Date().addingTimeInterval(Double(input["minutes"] as? Int ?? 60)*60)
                stand.unavailable=input["unavailable"] as? [String] ?? []
                version=UUID().uuidString.lowercased()
            }
            if command=="price",let key=input["item"] as? String,let price=input["price"] as? Int,
               let pos=stand.items.firstIndex(where:{$0.id==key}){
                stand.items[pos].price=price
                version=UUID().uuidString.lowercased()
            }
            owner=stand
            return try .decode(["role":"owner","practice":true,"login":"test-owner",
                "hasSponsor":true,"allowAssist":assistanceEnabled,
                "state":"active","stand":try value(stand),"profile":try value(SetupProfile.from(stand)),
                "version":version,"expiresAt":f.string(from:Date().addingTimeInterval(86400*30)),
                "verifiedAt":stamp])
        }
        if command=="draft" {
            if let profile=input["profile"] {
                draft=["version":version,"updated":stamp,"profile":profile]
            } else { draft=nil }
            return try .decode(["version":version,"updated":stamp])
        }
        if command=="issue",let profile=input["profile"] as? [String:Any],let key=profile["id"] as? String {
            var ticket: [String:Any]=["id":key,"profile":profile,"login":"test-stand","version":version,
                "ends":f.string(from:Date().addingTimeInterval(1200)),"purpose":"create"]
            pending=[ticket]
            draft=nil
            ticket["token"]=UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased()+"00000000"
            ticket["pin"]="123456"
            return try .decode(ticket)
        }
        if command=="cancel" { pending.removeAll() }
        var board=practice
        board["pending"]=pending
        board["businesses"]=[String]()
        board["draft"]=draft
        return try .decode(board)
    }

    private func shift(_ input:[String:Any],stamp:String) throws -> DeskSnapshot {
        let zero: [String:Any]=["sales":0,"expenses":0]
        let byMethod=["cash":zero,"transfer":zero,"card":zero]
        let totals: [String:Any]=["sales":0,"expenses":0,"saleCount":0,"expenseCount":0,"byMethod":byMethod]
        if input["op"] as? String=="week" {
            let now=Date()
            let days: [[String:Any]]=(0..<7).map { i in
                var day=totals
                day["day"]=SpecialHours.date(now.addingTimeInterval(Double(i-6)*86400))
                return day
            }
            var report=totals
            report["days"]=days
            report["from"]=days[0]["day"]
            report["through"]=days[6]["day"]
            report["items"]=[String]()
            return try .decode(["week":report])
        }
        if input["op"] as? String=="open" {
            var start=totals
            start["id"]=UUID().uuidString.lowercased()
            start["openedAt"]=stamp
            start["version"]=version
            start["opening"]=input["opening"] as? Int ?? 0
            start["expected"]=start["opening"]
            start["entries"]=[String]()
            current=start
        }
        var day=totals
        day["day"]=SpecialHours.date(Date())
        var data: [String:Any]=["today":day,"recent":[String]()]
        data["active"]=current
        return try .decode(["book":data])
    }
}
#endif
