import Foundation

// Read only synthetic responses from the in-memory desk suite. Keep request
// bodies and secrets out of test logs. Run the actual iPhone decoder and
// reject reports the owner screen would refuse to render.
@main
struct DeskChecks {
    private enum Invalid: Error { case payload, missing, report, profile }

    static func main() throws {
        let bytes = FileHandle.standardInput.readDataToEndOfFile()
        guard let cases = try JSONSerialization.jsonObject(with: bytes) as? [[String:Any]], !cases.isEmpty
        else { throw Invalid.payload }
        for (index, record) in cases.enumerated() {
            guard let operation = record["operation"] as? String,
                  let raw = record["reply"] as? [String:Any] else { throw Invalid.payload }
            do {
                let result = try DeskSnapshot.decode(raw)
                if let menu = result.profile {
                    let encoded = try JSONEncoder().encode(menu)
                    guard try JSONDecoder().decode(SetupProfile.self, from: encoded) == menu
                    else { throw Invalid.profile }
                }
                if raw["stand"] is [String:Any], result.stand == nil { throw Invalid.missing }
                if raw["profile"] is [String:Any], result.profile == nil { throw Invalid.missing }
                if raw["book"] != nil, result.book == nil { throw Invalid.missing }
                if raw["week"] != nil, result.week?.complete != true { throw Invalid.report }
                if let book = result.book, let active = book.active {
                    guard active.version != nil, active.entries != nil else { throw Invalid.missing }
                }
                if let days = result.week?.days, days.count != 7 { throw Invalid.report }
            } catch {
                print("Swift rejected response \(index + 1) for \(operation)")
                throw error
            }
        }
        print("Verified \(cases.count) in-memory desk responses in Swift")
    }
}
