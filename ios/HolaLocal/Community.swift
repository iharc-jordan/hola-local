import SwiftUI
import CoreImage
import CoreImage.CIFilterBuiltins

struct PracticeBusiness: View {
    @EnvironmentObject var m: MarketStore
    @State private var selected = ""
    @State private var state: Opening = .open
    @State private var sold: Set<String> = []
    @State private var duration = 120
    @State private var updated = false
    @State private var mode = 0
    private var active: Stand? { m.samples.first { $0.id == selected } ?? m.samples.first }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                Text(m.t("Mi negocio de prueba","Practice business")).font(.display(26))
                Text(m.t("Una actualización cambia tu menú y el enlace de tus clientes. Sin comisión.",
                         "Update your menu and the link customers use in one step. No commission."))
                Link(destination: m.config.menuTool(english: m.en)) {
                    LargeAction(label: m.t("Crear mi menú gratis","Make a free menu"),symbol:"menucard",tint:.mango)
                }
                Text(m.t("Guárdalo como imagen o imprímelo. Sin registro ni publicación automática.",
                         "Keep an image or print a copy. No sign-up or automatic posting."))
                    .font(.footnote).foregroundStyle(Color.slate)
                Link(destination: m.config.manage(english: m.en)) {
                    LargeAction(label: m.t("Entrar como negocio","Owner sign-in"),symbol:"arrow.up.right.square")
                }
                Text(m.t("Para negocios con acceso. Abre en el navegador de cualquier teléfono.",
                         "For approved owners. Opens in any phone browser."))
                    .font(.footnote).foregroundStyle(Color.slate)
                Divider()
                HStack {
                    Text(m.t("Prueba en este iPhone","Try it on this iPhone")).font(.display(22))
                    Spacer()
                    Button(m.t("Restablecer","Reset")) {
                        m.restartDemo()
                        if let stand = active { choose(stand) }
                        updated = false
                    }.font(.footnote.bold()).frame(minHeight: 44)
                }
                Text(m.t("Son negocios ficticios. Solo cambia la vista de ejemplo de este teléfono.",
                         "These are fictional businesses. Changes apply only to examples on this phone."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                if let stand = active {
                    Picker(m.t("Ejemplo","Example"),selection: $selected) {
                        ForEach(m.samples) { s in Text(s.name).tag(s.id) }
                    }
                    .pickerStyle(.menu).font(.headline)
                    .onChange(of:selected) { _,id in
                        if let example = m.samples.first(where:{ $0.id == id }) { choose(example) }
                    }
                    Picker(m.t("Editar","Edit"), selection: $mode) {
                        Text(m.t("Ahora","Live")).tag(0)
                        Text(m.t("Precios","Prices")).tag(1)
                        Text(m.t("Horarios","Hours")).tag(2)
                    }.pickerStyle(.segmented).onChange(of: mode) { _,_ in updated = false }
                    if mode == 0 {
                        states
                        if state == .open { itemControls(stand) }
                        Text(m.t("Duración de la actualización","How long to show it")).font(.headline)
                        Picker(m.t("Duración","Duration"), selection: $duration) {
                            ForEach([30,60,120,180,240], id:\.self) { value in
                                Text(value == 30 ? "30 min" : "\(value / 60) h").tag(value)
                            }
                        }.pickerStyle(.segmented)
                        Text(m.t("Al terminar, la disponibilidad vuelve a quedar por confirmar.",
                                 "When this expires, availability goes back to unconfirmed."))
                            .font(.footnote).foregroundStyle(Color.slate)
                        Button {
                            m.simulate(id: stand.id, state: state, minutes: duration, sold: sold)
                            updated = true
                        } label: {
                            LargeAction(label: m.t("Aplicar al ejemplo","Update example"),symbol:"checkmark")
                        }
                        .accessibilityIdentifier("apply-status")
                    } else {
                        SampleEditor(stand: stand, mode: mode, updated: $updated)
                            .id(stand.id + String(mode))
                    }
                    if updated {
                        if mode == 0 { StatusBadge(stand: stand) }
                        Button {
                            m.demoOnly = true
                            m.filter = Picks()
                            m.go(.nearby)
                            m.show(stand.id)
                        } label: {
                            LargeAction(label: m.t("Ver como cliente","See customer view"), symbol: "eye", tint: .mango)
                        }.accessibilityIdentifier("preview-stand")
                    }
                }
            }
            .onAppear { if let stand = active { choose(stand) } }
            .onChange(of:duration) { _,_ in updated = false }
            .padding(20).contentColumn().foregroundStyle(Color.ink)
        }
    }

    func choose(_ stand: Stand) {
        selected = stand.id
        state = stand.liveStatus(at: m.now, online: m.online)
        if state == .unknown || state == .scheduledClosed { state = .open; sold.removeAll() }
        else { sold = Set(stand.unavailable) }
        updated = false
    }

    var states: some View {
        LazyVGrid(columns:[GridItem(.flexible()),GridItem(.flexible())], spacing:10) {
            ForEach([Opening.open,.soldOut,.rain,.closed], id:\.self) { choice in
                Button { state = choice; updated = false } label: {
                    Label(choice.label(m.en), systemImage:choice.symbol)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(choice == state ? Color.cream : Color.ink)
                        .padding(.horizontal, 5).frame(maxWidth:.infinity,minHeight:55)
                        .background(choice == state ? Color.lagoon : .cream, in: RoundedRectangle(cornerRadius:15))
                }.buttonStyle(.plain).accessibilityAddTraits(choice == state ? [.isSelected] : [])
                .accessibilityIdentifier("simulate-" + choice.rawValue)
            }
        }
    }

    func itemControls(_ stand: Stand) -> some View {
        VStack(alignment: .leading,spacing: 6) {
            Text(m.t("Marca lo que se agotó","Mark sold-out items")).font(.headline)
            ForEach(stand.items) { product in
                Button {
                    if !sold.insert(product.id).inserted { sold.remove(product.id) }
                    updated = false
                } label: {
                    HStack {
                        Image(systemName: sold.contains(product.id) ? "checkmark.square.fill" : "square")
                        Text(product.name.text(m.en)).multilineTextAlignment(.leading)
                        Spacer()
                        Text("$\(product.price)").font(.footnote.bold())
                    }.frame(minHeight:44).contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
        }
    }
}

struct WelcomeSheet: View {
    @EnvironmentObject var m: MarketStore
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:16) {
                SheetTop(heading:m.t("Tu primera noche","Your first night"))
                Artwork(name:"stand").aspectRatio(1.72,contentMode:.fit)
                    .clipShape(RoundedRectangle(cornerRadius:21))
                SampleNotice(detail:true)
                Text("Selvanova · Playa del Carmen").font(.display(23))
                Text(m.t("Busca un lugar para cenar, confirma que siga abierto y muestra tu pedido en español. Los precios están en pesos mexicanos.",
                         "Pick dinner, check the latest update and show your order in Spanish. All prices are Mexican pesos."))
                    .fixedSize(horizontal:false,vertical:true)
                Button {
                    m.filter = Picks(budget:Budget())
                    m.go(.nearby)
                } label: { LargeAction(label:m.t("Cena para dos · hasta $200","Dinner for two · $200 budget"),symbol:"fork.knife",tint:.mango) }
                .accessibilityIdentifier("plan-dinner")
                Button {
                    m.filter = Picks(kind:"laundry")
                    m.go(.nearby)
                } label: { LargeAction(label:m.t("Buscar lavandería","Find laundry"),symbol:"washer") }
                .accessibilityIdentifier("find-laundry")
                Button { m.go(.counter) } label: {
                    Label(m.t("Frases para el mostrador","Spanish at the counter"),systemImage:"text.bubble")
                        .font(.headline).frame(minHeight:44)
                }
                Divider()
                Text(m.t("Comparte el barrio","Share the neighborhood")).font(.display(23))
                Text(m.t("El enlace abre en español o inglés sin instalar la app.",
                         "The link opens in Spanish or English with no installation."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                QRPanel(url:m.guestGuide)
            }.padding(20).foregroundStyle(Color.ink).contentColumn()
        }
    }
}

struct QRSheet: View {
    @EnvironmentObject var m: MarketStore
    let url: URL
    let heading: String
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:16) {
                SheetTop(heading:heading)
                if m.demo { SampleNotice(detail: true) }
                Text(m.t("Escanea para abrir el menú en otro teléfono.","Scan to open this menu on another phone."))
                QRPanel(url:url)
            }.padding(22).contentColumn().foregroundStyle(Color.ink)
        }
    }
}

struct QRPanel: View {
    @EnvironmentObject var m: MarketStore
    let url: URL
    @State private var code: UIImage?
    // Defer QR rendering so the welcome page opens even on a cold Core Image cache.
    nonisolated static func render(_ url: URL) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(url.absoluteString.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        let context = CIContext(options: [.useSoftwareRenderer: true])
        let scaled = output.transformed(by:CGAffineTransform(scaleX:9,y:9))
        guard let cg = context.createCGImage(scaled,from:scaled.extent) else { return nil }
        return UIImage(cgImage:cg)
    }
    var body: some View {
        VStack(spacing:16) {
            if let code {
                Image(uiImage:code).interpolation(.none).resizable().scaledToFit()
                    .frame(maxWidth:235).padding(24).background(Color.white, in: RoundedRectangle(cornerRadius:16))
                    .accessibilityLabel(m.t("Código QR para el enlace","QR code for the link"))
                    .accessibilityIdentifier("link-qr")
            } else {
                ProgressView().frame(height: 235)
            }
            Text(url.absoluteString).font(.caption).textSelection(.enabled).foregroundStyle(Color.slate)
                .multilineTextAlignment(.center)
            ShareLink(item:url) { LargeAction(label:m.t("Compartir enlace","Share link"),symbol:"square.and.arrow.up") }
        }.frame(maxWidth:.infinity)
        .task(id: url) {
            let link = url
            code = nil
            let result = await Task.detached(priority: .userInitiated) { QRPanel.render(link) }.value
            if !Task.isCancelled { code = result }
        }
    }
}

struct AboutSheet: View {
    @EnvironmentObject var m: MarketStore
    @State private var confirmation = false
    @State private var cleared = false

    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:16) {
                SheetTop(heading:"Hola Local")
                Artwork(name:"stand").aspectRatio(1.85,contentMode:.fit).clipShape(RoundedRectangle(cornerRadius:22))
                Text(m.t("Una esquina a la vez","One corner at a time")).font(.display(23))
                Text(m.t("Los negocios aprueban su menú y actualizan lo que les queda. Aparecer es gratis. Entre los negocios con la misma disponibilidad, el primer lugar cambia cada día.",
                         "Owners approve their menus and update what’s left. Listings are free. Places with the same availability take turns appearing first each day."))
                Text(m.t("El horario especial es un plan. El aviso en vivo tiene prioridad y dura hasta cuatro horas. La hora es la de Playa. A los 30 días sin revisión, el menú deja de aparecer.",
                         "Special hours are a plan. Live updates take priority for up to four hours, in Playa time. We hide menus after 30 days without review."))
                Text(m.t("Privacidad","Privacy")).font(.display(22))
                Text(m.t("Explora sin cuenta ni ubicación. Tus favoritos y pedidos guardados se quedan en tu iPhone. Solo guardamos un pedido manual si lo pides. El efectivo y la división de la cuenta se borran al cerrar la app. No tramitamos pagos ni enviamos pedidos.",
                         "Browse without an account or location permission. Saved places and orders stay on this iPhone. Counter orders are saved only when you ask. Cash and the split stay in memory only. We don’t process payments or send orders."))
                Text(m.t("Consultamos el menú público en Supabase. Al abrir un enlace o el panel del negocio, el proveedor recibe tu solicitud. Cada proveedor puede registrar datos técnicos, como la dirección IP.",
                         "Menus load from Supabase. When you open a link or the owner page, the destination receives your request. Providers may log technical details such as IP addresses."))
                Text(m.t("Para negocios, el panel privado guarda cuentas, borradores, permisos y movimientos de caja en Supabase. La ficha aprobada incluye solo los datos públicos elegidos. En Cuenta puedes eliminar tu acceso y los datos del negocio.",
                         "The business dashboard stores accounts, drafts, permissions and shift records in Supabase. An approved listing shows the selected public details. Delete your business account and data under Account."))
                Text(m.t("WhatsApp abre un borrador. Uber Eats y Rappi usan sus propios precios, disponibilidad y cobro.",
                         "WhatsApp opens a draft. Uber Eats and Rappi handle their own prices, availability and payments."))
                Button { confirmation = true } label: {
                    Label(cleared ? m.t("Guardados borrados","Saved data cleared") :
                            m.t("Borrar guardados y pedidos","Clear saved places and orders"),systemImage:"trash")
                        .foregroundStyle(Color.orangeInk).frame(minHeight:44)
                }
                .confirmationDialog(m.t("Se borrarán tus favoritos y combinaciones de este iPhone.",
                                         "This will remove favorites and saved combinations from this iPhone."),
                                    isPresented:$confirmation,titleVisibility:.visible) {
                    Button(m.t("Borrar","Clear"),role:.destructive) { m.clearPersonalData(); cleared = true }
                }
                Divider()
                Text(m.t("Para corregir información durante el piloto, usa la opción de comentarios de TestFlight.",
                         "To flag incorrect information during the pilot, send feedback through TestFlight."))
                Text("1.0 · Selvanova, Playa del Carmen · Fraunces (SIL OFL 1.1)")
                    .font(.caption).foregroundStyle(Color.slate)
            }.padding(20).foregroundStyle(Color.ink).contentColumn()
        }
    }
}
