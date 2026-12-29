import SwiftUI

struct DeliveryChoices: View {
    let stand: Stand
    @EnvironmentObject private var market: MarketStore

    var body: some View {
        if market.online, !stand.isExample, stand.valid(at:market.now), !stand.laundry,
           let channels=stand.channels, channels.destination(uber:true) != nil || channels.destination(uber:false) != nil {
            VStack(alignment:.leading,spacing:9) {
                Text(market.t("Entrega a domicilio","Delivery")).font(.display(20))
                Text(market.t("Cada plataforma confirma precios, horario y disponibilidad. Arma tu pedido allí.",
                              "Each service confirms prices, hours and availability. Build your delivery order there."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                if let url=channels.destination(uber:true) {
                    VerifiedExternal(stand:stand,destination:url,platform:"Uber Eats")
                }
                if let url=channels.destination(uber:false) {
                    VerifiedExternal(stand:stand,destination:url,platform:"Rappi")
                }
            }.padding(16).frame(maxWidth:.infinity,alignment:.leading).borderPaper(17)
        }
    }
}

// If a menu or contact changed since the customer read it, stop at the
// updated listing instead of sending a stale order or opening an old number.
struct VerifiedExternal: View {
    let stand: Stand
    let destination: URL
    let platform: String
    @EnvironmentObject private var market: MarketStore
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    @State private var pending = false
    @State private var warning = ""
    @State private var operation: Task<Void,Never>?

    var body: some View {
        VStack(alignment:.leading,spacing:6) {
            Button {
                pending=true
                warning=""
                operation=Task { @MainActor in
                    defer { pending=false }
                    guard await valid(), !Task.isCancelled, phase == .active else {
                        guard !Task.isCancelled else { return }
                        warning=market.t("Revisa la ficha actualizada y tu conexión antes de continuar.",
                                         "Check the updated listing and your connection before continuing.")
                        await market.refresh(force:true)
                        return
                    }
                    openURL(destination)
                }
            } label: {
                if pending {
                    ProgressView().frame(maxWidth:.infinity,minHeight:52)
                } else if platform == "WhatsApp" {
                    LargeAction(label:market.t("Revisar en WhatsApp","Review in WhatsApp"),symbol:"message")
                } else {
                    Label((market.en ? "Open in " : "Abrir en ") + platform,systemImage:"arrow.up.forward.app")
                        .font(.headline).frame(maxWidth:.infinity,minHeight:48)
                        .background(Color.lagoon.opacity(0.09),in:RoundedRectangle(cornerRadius:14))
                }
            }
            .disabled(pending)
            .accessibilityIdentifier("customer-"+platform)
            if !warning.isEmpty { Text(warning).font(.callout).foregroundStyle(Color.orangeInk) }
        }
        .onDisappear { operation?.cancel() }
        .onChange(of:phase) { _,next in if next != .active { operation?.cancel() } }
    }

    private func valid() async -> Bool {
        guard market.online,!stand.isExample,stand.valid(at:Date()),
              var parts=URLComponents(url:market.config.endpoint,resolvingAgainstBaseURL:false) else { return false }
        parts.path="/rest/v1/stands"
        parts.queryItems=[URLQueryItem(name:"id",value:"eq."+stand.id),URLQueryItem(name:"select",value:"*")]
        guard let url=parts.url else { return false }
        var req=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:9)
        req.setValue(market.config.publishableKey,forHTTPHeaderField:"apikey")
        do {
            let (bytes,response)=try await URLSession.shared.data(for:req)
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let latest=try Stand.released(bytes,at:Date()).first,latest==stand else { return false }
            if platform == "WhatsApp" {
                return destination.host == "wa.me" && !latest.state(at:Date(),online:true).paused &&
                       latest.whatsapp.map { destination.path == "/" + $0 } == true
            }
            return !latest.laundry && latest.channels?.destination(uber:platform == "Uber Eats")==destination
        } catch { return false }
    }
}
