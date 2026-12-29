import SwiftUI
import UIKit
import CoreTransferable

// Only the two canonical restaurant URLs can leave this form. The owner
// edits WhatsApp separately with the rest of the approved listing.
private struct OwnerLinks: Equatable {
    var uber: String
    var rappi: String

    init(_ saved: OrderChannels?) {
        uber = saved?.uberEats ?? ""
        rappi = saved?.rappi ?? ""
    }

    static func clean(_ text: String, uber: Bool) -> String {
        OrderChannels.clean(text, uber: uber)?.absoluteString ?? ""
    }

    var normalized: OwnerLinks {
        var value = self
        value.uber = Self.clean(uber, uber: true)
        value.rappi = Self.clean(rappi, uber: false)
        return value
    }

    var empty: Bool { uber.isEmpty && rappi.isEmpty }

    var valid: Bool {
        let next = normalized
        return (uber.isEmpty || !next.uber.isEmpty) && (rappi.isEmpty || !next.rappi.isEmpty)
    }

    func adds(to original: OwnerLinks) -> Bool {
        (!uber.isEmpty && uber != original.uber) || (!rappi.isEmpty && rappi != original.rappi)
    }

    var payload: [String: Any] {
        let links = normalized
        var values: [String: Any] = ["uberEats": NSNull(), "rappi": NSNull()]
        if !links.uber.isEmpty { values["uberEats"] = links.uber }
        if !links.rappi.isEmpty { values["rappi"] = links.rappi }
        return values
    }
}

struct OwnerChannels: View {
    let snapshot: DeskSnapshot
    let english: Bool
    let call: ([String: Any]) async throws -> DeskSnapshot
    let update: (DeskSnapshot) -> Void

    @EnvironmentObject private var market: MarketStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var original: OwnerLinks
    @State private var form: OwnerLinks
    @State private var version: String
    @State private var approval: OwnerLinks?
    @State private var working = false
    @State private var saved = false
    @State private var error: String?
    @State private var leaving = false
    @State private var now = Date()
    @FocusState private var focus: String?

    init(snapshot: DeskSnapshot, english: Bool,
         call: @escaping ([String: Any]) async throws -> DeskSnapshot,
         update: @escaping (DeskSnapshot) -> Void) {
        self.snapshot = snapshot
        self.english = english
        self.call = call
        self.update = update
        let links = OwnerLinks(snapshot.practice ? nil : snapshot.channels)
        _original = State(initialValue: links)
        _form = State(initialValue: links)
        _version = State(initialValue: snapshot.version ?? "")
    }

    private func t(_ es: String, _ en: String) -> String { english ? en : es }
    private var restaurant: Bool { snapshot.profile?.kind == "food" || snapshot.profile?.kind == "treat" }
    private var stale: Bool { !snapshot.practice && (version.isEmpty || version != snapshot.version) }
    private var dirty: Bool { !snapshot.practice && (!form.valid || form.normalized != original) }
    private var adding: Bool { form.normalized.adds(to: original) }
    private var canAdd: Bool { restaurant && active(at: now) != nil }
    private var changed: String {
        t("Tu ficha cambió. Actualiza y revisa los enlaces.",
          "Your listing changed. Refresh and review the links.")
    }

    private func active(at date: Date) -> Stand? {
        guard !snapshot.practice, snapshot.state == "active", !stale,
              let stand = snapshot.stand, stand.id == snapshot.profile?.id, stand.valid(at: date),
              let end = snapshot.expiresAt ?? snapshot.verifiedAt?.addingTimeInterval(30 * 86400),
              end > date else { return nil }
        return stand
    }

    private func canSave(at date: Date) -> Bool {
        guard !snapshot.practice, !working, error == nil, !stale, form.valid, dirty, approval == form,
              restaurant || form.normalized.empty else { return false }
        return !adding || active(at: date) != nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(t("Pedidos", "Order links")).font(.display(30)).accessibilityAddTraits(.isHeader)
                Text(verbatim: snapshot.profile?.name ?? "").font(.headline).foregroundStyle(Color.slate)
                if snapshot.practice {
                    Label(t("Prueba privada · Sin enlaces públicos", "Private practice · No public links"),
                          systemImage: "lock.fill")
                        .font(.subheadline.bold()).padding(12)
                        .background(Color.sand, in: RoundedRectangle(cornerRadius: 14))
                    if restaurant {
                        OwnerDeliveryPractice(english: english).id(snapshot.profile?.id)
                    }
                } else if canAdd || !original.empty || !form.empty {
                    delivery
                }
                contact
                if let profile = snapshot.profile { OwnerReplies(profile: profile, english: english) }
            }.padding(18).contentColumn()
        }
        .scrollDismissesKeyboard(.interactively)
        .disabled(working || stale || error != nil)
        .safeAreaInset(edge: .bottom, spacing: 0) { feedback }
        .navigationBarBackButtonHidden(dirty || working)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                if dirty && !working {
                    Button { leaving = true } label: {
                        Image(systemName: "chevron.left").frame(width: 44, height: 44)
                    }.accessibilityLabel(t("Volver", "Back"))
                }
            }
        }
        .confirmationDialog(t("Tienes cambios sin guardar", "You have unsaved changes"),
                            isPresented: $leaving, titleVisibility: .visible) {
            Button(t("Salir sin guardar", "Discard changes"), role: .destructive) { dismiss() }
            Button(t("Seguir editando", "Keep editing"), role: .cancel) {}
        }
        .task {
            while !Task.isCancelled {
                now = Date()
                do { try await Task.sleep(for: .seconds(15)) } catch { return }
            }
        }
    }

    private var delivery: some View {
        VStack(alignment: .leading, spacing: 13) {
            Text(t("A domicilio", "Delivery")).font(.display(24)).accessibilityAddTraits(.isHeader)
            Text(canAdd ? t("Opcional. Pega la página completa del restaurante y comprueba la dirección.",
                            "Optional. Paste the full restaurant link and check its address.") :
                    t("Solo puedes quitar enlaces. Para agregarlos necesitas una ficha pública de comida o postres.",
                      "You can only remove links. Adding them requires a public food or treats listing."))
                .font(.callout).foregroundStyle(Color.slate)
            if canAdd || !original.uber.isEmpty || !form.uber.isEmpty {
                provider(uber: true)
            }
            if canAdd || !original.rappi.isEmpty || !form.rappi.isEmpty {
                provider(uber: false)
            }
            if dirty && form.valid {
                if adding && !canAdd {
                    Text(t("La ficha ya no está publicada. Quita los cambios o vuelve a tu panel.",
                           "Your listing is no longer public. Remove the changes or return to your dashboard."))
                        .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                } else if !restaurant && !form.normalized.empty {
                    Text(t("Quita ambos enlaces para guardar.", "Remove both links to save."))
                        .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                } else {
                    Toggle(isOn: Binding(get: { approval == form }, set: { approval = $0 ? form : nil })) {
                        Text(adding ?
                             t("Son enlaces de mi negocio y autorizo su publicación.",
                               "These links belong to my business and I authorize publication.") :
                             t("Confirmo que quiero quitar los enlaces marcados.",
                               "I confirm removal of the selected links."))
                            .font(.subheadline.bold()).fixedSize(horizontal: false, vertical: true)
                    }.accessibilityIdentifier("channels-consent")
                }
            }
            Button { save() } label: {
                LargeAction(label: dirty && !adding ? t("Guardar y quitar", "Save removals") :
                                t("Guardar enlaces", "Save links"), symbol: "checkmark")
            }
            .buttonStyle(.plain).disabled(!canSave(at: now)).opacity(canSave(at: now) ? 1 : 0.45)
            .accessibilityIdentifier("channels-save")
            Text(t("Cada app maneja sus precios y pedidos. Las ventas no se registran aquí automáticamente.",
                   "Each app handles its own prices and orders. Sales aren’t recorded here automatically."))
                .font(.footnote).foregroundStyle(Color.slate)
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    private func field(_ uber: Bool) -> Binding<String> {
        Binding(get: { uber ? form.uber : form.rappi }, set: { input in
            let raw = input.trimmingCharacters(in: .whitespacesAndNewlines)
            // Strip location, referral and tracking parameters on paste.
            let clean = OwnerLinks.clean(raw, uber: uber)
            let value = clean.isEmpty ? raw : clean
            if uber { form.uber = value } else { form.rappi = value }
            approval = nil
            saved = false
        })
    }

    private func provider(uber: Bool) -> some View {
        let key = uber ? "uberEats" : "rappi"
        let name = uber ? "Uber Eats" : "Rappi"
        let example = uber ? "https://www.ubereats.com/mx/store/…" : "https://www.rappi.com.mx/restaurantes/…"
        let value = field(uber)
        let previous = uber ? original.uber : original.rappi
        let text = value.wrappedValue
        let url = OrderChannels.clean(text, uber: uber)
        let undo = text.isEmpty && !previous.isEmpty
        return VStack(alignment: .leading, spacing: 5) {
            Text(verbatim: name).font(.headline)
            if canAdd {
                TextField(example, text: value, axis: .vertical)
                    .font(.subheadline).lineLimit(1...4)
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($focus, equals: key).submitLabel(.done).onSubmit { focus = nil }
                    .padding(12).frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
                    .background(Color.paper, in: RoundedRectangle(cornerRadius: 12))
                    .accessibilityLabel(Text(verbatim: name)).accessibilityIdentifier("channels-" + key)
            } else if let url {
                Text(verbatim: url.absoluteString).font(.footnote).foregroundStyle(Color.slate)
            }
            if !text.isEmpty && url == nil {
                Text(uber ? t("Usa la página de la tienda en ubereats.com.", "Use the store page on ubereats.com.") :
                         t("Usa la página del restaurante en rappi.com.mx.", "Use the restaurant page on rappi.com.mx."))
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                    .accessibilityIdentifier("channels-invalid-" + key)
            } else if undo {
                Text(t("Se quitará al guardar.", "Will be removed when saved."))
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
            }
            HStack(spacing: 10) {
                if let url {
                    Link(destination: url) {
                        Label(t("Revisar", "Check page"), systemImage: "arrow.up.right.square")
                            .frame(minHeight: 44)
                    }.accessibilityLabel(t("Revisar en ", "Check on ") + name)
                        .accessibilityIdentifier("channels-check-" + key)
                }
                Spacer(minLength: 0)
                if !text.isEmpty || undo {
                    Button {
                        focus = nil
                        value.wrappedValue = undo ? previous : ""
                    } label: {
                        Text(undo ? t("Deshacer", "Undo") : t("Quitar", "Remove"))
                            .foregroundStyle(undo ? Color.lagoon : Color.orangeInk).frame(minHeight: 44)
                    }
                    .accessibilityLabel((undo ? t("Restaurar ", "Restore ") : t("Quitar ", "Remove ")) + name)
                    .accessibilityIdentifier("channels-remove-" + key)
                }
            }.font(.subheadline.bold())
        }
    }

    private var contact: some View {
        let phone = snapshot.profile?.whatsapp ?? ""
        let formatted = phone.range(of: #"^[1-9][0-9]{7,14}$"#, options: .regularExpression) != nil
        let edit = snapshot.state == "active" ? t("Editar", "Edit") : t("Editar ficha", "Edit listing")
        return VStack(alignment: .leading, spacing: 10) {
            Text("WhatsApp").font(.display(24)).accessibilityAddTraits(.isHeader)
            Text(verbatim: formatted ? "+" + phone : t("Sin número en la ficha", "No number on file"))
                .font(.headline.monospacedDigit()).accessibilityIdentifier("channels-whatsapp")
            Text(t("Para cambiar el número, vuelve al panel y toca «\(edit)». En el paso 3 abre «WhatsApp y mapa».",
                   "To change the number, go back to your dashboard and tap “\(edit)”. Open “WhatsApp & map” in step 3."))
                .font(.callout).foregroundStyle(Color.slate)
            if active(at: now) != nil {
                Button { shareListing() } label: {
                    Label(t("Compartir ficha", "Share listing"), systemImage: "square.and.arrow.up")
                        .font(.headline).frame(minHeight: 44)
                }.accessibilityIdentifier("channels-share")
                Text(t("Abre un borrador en WhatsApp con tu ficha pública. Tú eliges el contacto y decides si lo envías.",
                       "Opens a WhatsApp draft with your public listing. You choose the contact and whether to send it."))
                    .font(.footnote).foregroundStyle(Color.slate)
            } else if !snapshot.practice {
                Text(t("Podrás compartir tu ficha cuando esté publicada.",
                       "You can share your listing once it’s public."))
                    .font(.footnote).foregroundStyle(Color.slate)
            }
        }.padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    // Build the message from the published listing only. No recipient, account
    // data, edited field values or private owner URL go into the draft.
    private func shareListing() {
        guard let stand = active(at: Date()) else { now = Date(); return }
        let link = market.config.link(english: english, stand: stand)
        guard link.scheme == "https", link.host != nil, link.user == nil, link.password == nil,
              link.fragment == nil, var draft = URLComponents(string: "https://wa.me/") else { return }
        let message = t("Mi negocio en Hola Local", "My business on Hola Local") + "\n" + link.absoluteString
        draft.queryItems = [URLQueryItem(name: "text", value: message)]
        draft.percentEncodedQuery = draft.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        if let url = draft.url { openURL(url) }
    }

    @ViewBuilder private var feedback: some View {
        if working || error != nil || stale || saved {
            VStack(alignment: .leading, spacing: 6) {
                if working {
                    ProgressView(t("Un momento…", "One moment…")).frame(maxWidth: .infinity, minHeight: 44)
                } else if error != nil || stale {
                    Text(verbatim: error ?? changed).font(.callout.bold()).foregroundStyle(Color.orangeInk)
                        .accessibilityIdentifier("channels-error")
                    Button { request(nil) } label: {
                        Label(t("Descartar cambios y actualizar", "Discard edits and refresh"),
                              systemImage: "arrow.clockwise").font(.subheadline.bold()).frame(minHeight: 44)
                    }.accessibilityIdentifier("channels-refresh")
                } else {
                    HStack {
                        Label(t("Enlaces actualizados.", "Order links updated."), systemImage: "checkmark.circle.fill")
                            .font(.callout.bold()).foregroundStyle(Color.lagoon)
                            .accessibilityIdentifier("channels-success")
                        Spacer()
                        Button { saved = false } label: {
                            Image(systemName: "xmark").frame(width: 44, height: 44)
                        }.accessibilityLabel(t("Cerrar aviso", "Dismiss message"))
                    }
                }
            }
            .padding(.horizontal, 18).padding(.vertical, 8).contentColumn()
            .background(Color.cream.ignoresSafeArea(edges: .bottom))
            .overlay(alignment: .top) { Divider() }
        }
    }

    private func save() {
        let date = Date()
        now = date
        guard canSave(at: date) else { return }
        request(form.normalized)
    }

    // After an uncertain result, fetch the saved listing before retrying.
    // Never silently apply an old form to the new version.
    private func request(_ next: OwnerLinks?) {
        guard !snapshot.practice, !working, let id = snapshot.profile?.id else { return }
        var payload: [String: Any] = ["action": "me"]
        if let next {
            guard canSave(at: Date()), next == form.normalized else { return }
            payload = ["action": "channels", "channels": next.payload, "version": version,
                       "terms": "in-person-v1", "approve": true]
        }
        focus = nil
        working = true
        saved = false
        approval = nil
        Task { @MainActor in
            defer { working = false }
            do {
                let fresh = try await call(payload)
                let links = OwnerLinks(fresh.channels)
                guard fresh.profile?.id == id, let revision = fresh.version, !revision.isEmpty,
                      next == nil || next == links else {
                    self.error = changed
                    return
                }
                version = revision
                original = links
                form = links
                now = Date()
                self.error = nil
                saved = next != nil
                update(fresh)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// The practice panel takes no profile data or callbacks. A paste is inspected
// once on this device. Keep only the result, never the raw or cleaned URL.
private enum OwnerDeliveryCheck: Equatable {
    case empty
    case invalid
    case valid(example: Bool, stripped: Bool)

    static func inspect(_ input: String, uber: Bool, example: Bool = false) -> Self {
        guard let clean = OrderChannels.clean(input, uber: uber),
              clean.query == nil, clean.fragment == nil else { return .invalid }
        return .valid(example: example, stripped: input.contains("?") || input.contains("#"))
    }

    var accepted: Bool {
        if case .valid = self { return true }
        return false
    }
}

private struct OwnerDeliveryPractice: View {
    let english: Bool
    @State private var expanded = false
    @State private var uber: OwnerDeliveryCheck = .empty
    @State private var rappi: OwnerDeliveryCheck = .empty
    @Environment(\.dynamicTypeSize) private var typeSize

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button {
                expanded.toggle()
                if !expanded { reset() }
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(t("Probar entregas", "Try delivery links")).font(.display(23))
                        Text("Uber Eats · Rappi").font(.subheadline).foregroundStyle(Color.slate)
                    }.multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: expanded ? "chevron.up" : "chevron.down").foregroundStyle(Color.lagoon)
                }.frame(minHeight: 48).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityIdentifier("channels-practice")
            .accessibilityValue(Text(expanded ? t("Abierto", "Expanded") : t("Cerrado", "Collapsed")))
            if expanded {
                Text(t("Usa ejemplos ficticios o pega el enlace de un restaurante. Este iPhone solo revisa el formato. No abre, guarda ni publica los enlaces.",
                       "Try fictional examples or paste a restaurant link. This iPhone checks only the format. It won’t open, save or publish links."))
                    .font(.callout).foregroundStyle(Color.slate)
                    .fixedSize(horizontal: false, vertical: true)
                Button { examples() } label: {
                    LargeAction(label: t("Usar ejemplos", "Try examples"), symbol: "sparkles", tint: .mango)
                }.buttonStyle(.plain).accessibilityIdentifier("channels-practice-examples")
                provider(uber: true, result: $uber)
                Divider()
                provider(uber: false, result: $rappi)
                if uber.accepted || rappi.accepted {
                    Text(t("Así se verían los botones", "Button preview"))
                        .font(.headline).accessibilityAddTraits(.isHeader)
                    if uber.accepted { preview(uber: true) }
                    if rappi.accepted { preview(uber: false) }
                }
                if uber != .empty || rappi != .empty {
                    Button(action: reset) {
                        Label(t("Reiniciar prueba", "Reset test"), systemImage: "arrow.counterclockwise")
                            .font(.subheadline.bold()).frame(minHeight: 44)
                    }.accessibilityIdentifier("channels-practice-reset")
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    private func provider(uber: Bool, result: Binding<OwnerDeliveryCheck>) -> some View {
        let platform = uber ? "Uber Eats" : "Rappi"
        let key = uber ? "uberEats" : "rappi"
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5)) :
            AnyLayout(HStackLayout(spacing: 8))
        return VStack(alignment: .leading, spacing: 6) {
            layout {
                Text(verbatim: platform).font(.headline).frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 6) {
                    PasteButton(payloadType: String.self) { pasted in
                        result.wrappedValue = .inspect(pasted.first ?? "", uber: uber)
                    }
                    .frame(minHeight: 44)
                    .accessibilityLabel(t("Pegar enlace de ", "Paste link for ") + platform)
                    .accessibilityIdentifier("channels-practice-paste-" + key)
                    if result.wrappedValue != .empty {
                        Button { result.wrappedValue = .empty } label: {
                            Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44)
                                .foregroundStyle(Color.slate)
                        }
                        .accessibilityLabel(t("Borrar prueba de ", "Clear test for ") + platform)
                        .accessibilityIdentifier("channels-practice-clear-" + key)
                    }
                }
            }
            switch result.wrappedValue {
            case .empty:
                EmptyView()
            case .invalid:
                let problem = uber ?
                    t("Pega la página completa de la tienda en ubereats.com.", "Paste the full store link from ubereats.com.") :
                    t("Pega la página del restaurante en rappi.com.mx.", "Paste the restaurant page from rappi.com.mx.")
                Label(problem, systemImage: "exclamationmark.circle")
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
                    .accessibilityIdentifier("channels-practice-invalid-" + key)
            case .valid(let example, let stripped):
                let subject = example ? t("Ejemplo válido", "Valid example") : t("Formato válido", "Valid format")
                let note = stripped ? t(" · Parámetros eliminados", " · Extra parameters removed") : ""
                Label(subject + note, systemImage: "checkmark.circle.fill")
                    .font(.footnote.bold()).foregroundStyle(Color.lagoon)
                    .accessibilityIdentifier("channels-practice-valid-" + key)
            }
        }
    }

    private func preview(uber: Bool) -> some View {
        let key = uber ? "uberEats" : "rappi"
        let title = t("Abrir en ", "Open in ") + (uber ? "Uber Eats" : "Rappi")
        return Label(title, systemImage: "arrow.up.forward.app")
            .font(.headline).foregroundStyle(Color.lagoon)
            .padding(9).frame(maxWidth: .infinity, minHeight: 48)
            .background(Color.lagoon.opacity(0.09), in: RoundedRectangle(cornerRadius: 14))
            .accessibilityLabel(t("Vista previa de botón. ", "Button preview. ") + title)
            .accessibilityIdentifier("channels-practice-preview-" + key)
    }

    private func examples() {
        uber = .inspect("https://www.ubereats.com/mx/store/cocina-de-prueba/HolaLocalDemo0001?utm_source=prueba",
                        uber: true, example: true)
        rappi = .inspect("https://www.rappi.com.mx/restaurantes/000000000000000-cocina-de-prueba#ejemplo",
                         uber: false, example: true)
    }

    private func reset() {
        uber = .empty
        rappi = .empty
    }
}

private struct OwnerReplies: View {
    let profile: SetupProfile
    let english: Bool
    @State private var messageEnglish: Bool
    @State private var choice = 0
    @State private var copied = false

    init(profile: SetupProfile, english: Bool) {
        self.profile = profile
        self.english = english
        _messageEnglish = State(initialValue: english)
    }

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    private var message: String {
        let en = messageEnglish
        switch choice {
        case 1:
            return en ? "Hi! What do you need and for what time? I’ll confirm availability and the total here." :
                "¡Hola! ¿Qué necesitas y para qué hora? Te confirmo la disponibilidad y el total por aquí."
        case 2:
            return en ? "Hi! Your order is ready for pickup. What time will you be here?" :
                "¡Hola! Ya está listo tu pedido. ¿A qué hora pasas a recogerlo?"
        case 3:
            return en ? "Thanks for reaching out. That’s unavailable at the moment. Can I suggest another option?" :
                "Gracias por escribir. Por ahora no está disponible. ¿Te puedo sugerir otra opción?"
        default:
            if profile.kind == "laundry" {
                return en ? "Hi, do you have availability? Could you confirm the total and when I can pick up my laundry?" :
                    "Hola, ¿tienen disponibilidad? ¿Me confirma el total y cuándo podría recoger mi ropa?"
            }
            var lines = [en ? "Hi, can I place an order for pickup?" : "Hola, ¿puedo hacer un pedido para recoger?"]
            if let item = profile.items.first { lines.append("1 × " + item.name.text(en)) }
            lines.append(en ? "Could you confirm the total and pickup time? Thanks!" :
                         "¿Me confirma el total y a qué hora podría pasar? ¡Gracias!")
            return lines.joined(separator: "\n")
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(t("Mensajes", "Messages")).font(.display(24)).accessibilityAddTraits(.isHeader)
            Text(t("Prueba una consulta o copia una respuesta. Aquí no se envía nada.",
                   "Preview an inquiry or copy a reply. Nothing is sent here."))
                .font(.footnote).foregroundStyle(Color.slate)
            Picker(t("Idioma del mensaje", "Message language"), selection: $messageEnglish) {
                Text("Español").tag(false)
                Text("English").tag(true)
            }.pickerStyle(.segmented).accessibilityIdentifier("channels-language")
            Picker(t("Mensaje", "Message"), selection: $choice) {
                Text(t("Consulta de cliente", "Customer inquiry")).tag(0)
                Text(t("Preguntar qué necesita", "Ask what they need")).tag(1)
                Text(t("Listo para recoger", "Ready for pickup")).tag(2)
                Text(t("Ofrecer otra opción", "Offer an alternative")).tag(3)
            }.pickerStyle(.menu).accessibilityIdentifier("channels-reply")
            Text(verbatim: message).font(.callout).fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled).padding(13).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.leaf, in: RoundedRectangle(cornerRadius: 14))
                .accessibilityIdentifier("channels-preview")
            Button {
                UIPasteboard.general.string = message
                copied = true
            } label: {
                Label(copied ? t("Texto copiado", "Copied") : t("Copiar texto", "Copy text"),
                      systemImage: copied ? "checkmark" : "doc.on.doc")
                    .font(.subheadline.bold()).frame(minHeight: 44)
            }.accessibilityIdentifier("channels-copy")
        }
        .onChange(of: message) { _, _ in copied = false }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }
}
