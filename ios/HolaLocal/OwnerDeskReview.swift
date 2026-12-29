import SwiftUI

private struct OwnerDeskLanguage: View {
    @Binding var previewEnglish: Bool
    let english: Bool

    var body: some View {
        Picker(english ? "Customer language" : "Idioma del cliente", selection: $previewEnglish) {
            Text("Español").tag(false)
            Text("English").tag(true)
        }
        .pickerStyle(.segmented)
        .accessibilityIdentifier("owner-preview-language")
    }
}

struct OwnerDeskPreview: View {
    let profile: SetupProfile
    let english: Bool
    let stand: Stand?
    @State private var previewEnglish: Bool

    init(profile: SetupProfile, english: Bool, stand: Stand?) {
        self.profile = profile
        self.english = english
        self.stand = stand
        _previewEnglish = State(initialValue: english)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                OwnerDeskLanguage(previewEnglish: $previewEnglish, english: english)
                if let stand {
                    TimelineView(.periodic(from: .now, by: 15)) { moment in
                        let state = stand.state(at: moment.date, online: true)
                        VStack(alignment: .leading, spacing: 9) {
                            Label(OwnerDeskShift.label(state, stand: stand, english: previewEnglish),
                                  systemImage: state.symbol)
                                .font(.headline)
                            ForEach(stand.schedule(at: moment.date)) { entry in
                                Text(entry.description(at: moment.date, en: previewEnglish)).font(.subheadline)
                            }
                            if state == .open && !stand.unavailable.isEmpty {
                                let unavailable = stand.items.filter { stand.unavailable.contains($0.id) }
                                let summary = unavailable.map { $0.name.text(previewEnglish) }.joined(separator: " · ")
                                let label = stand.laundry ? (previewEnglish ? "Booked" : "Sin cupo") : (previewEnglish ? "Sold out" : "Agotado")
                                Text(verbatim: label + " · " + summary).font(.subheadline)
                            }
                        }
                        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(state.paused ? Color.sand : Color.leaf, in: RoundedRectangle(cornerRadius: 15))
                    }
                }
                SetupPreview(profile: profile, english: previewEnglish)
            }.padding(18).contentColumn()
        }
    }
}

struct OwnerDeskShare: View {
    let stand: Stand
    let english: Bool
    let config: Configuration
    @State private var previewEnglish: Bool

    init(stand: Stand, english: Bool, config: Configuration) {
        self.stand = stand
        self.english = english
        self.config = config
        _previewEnglish = State(initialValue: english)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(verbatim: stand.name).font(.display(28)).accessibilityAddTraits(.isHeader)
                Text(english ? "Choose the language for your public link. Customers can open it without installing the app." :
                        "Elige el idioma del enlace público. Tus clientes pueden abrirlo sin instalar la app.")
                    .font(.callout).foregroundStyle(Color.slate)
                OwnerDeskLanguage(previewEnglish: $previewEnglish, english: english)
                QRPanel(url: config.link(english: previewEnglish, stand: stand))
                    .id(previewEnglish)
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("owner-public-qr")
            }.padding(20).contentColumn()
        }
    }
}

// Only the final, normalized listing can be approved. Editing again always resets
// consent. The operator's language is independent of the public preview language.
struct OwnerDeskReview: View {
    let english: Bool
    let practice: Bool
    let active: Bool
    let allowPrivate: Bool
    let savePrivate: (SetupProfile) -> Void
    let submit: (SetupProfile) -> Void

    @State private var profile: SetupProfile
    @State private var editing: Bool
    @State private var previewEnglish: Bool
    @State private var approved = false

    init(profile: SetupProfile, editing: Bool, english: Bool, practice: Bool, active: Bool,
         allowPrivate: Bool, savePrivate: @escaping (SetupProfile) -> Void,
         submit: @escaping (SetupProfile) -> Void) {
        _profile = State(initialValue: profile)
        _editing = State(initialValue: editing)
        _previewEnglish = State(initialValue: english)
        self.english = english
        self.practice = practice
        self.active = active
        self.allowPrivate = allowPrivate
        self.savePrivate = savePrivate
        self.submit = submit
    }

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    var body: some View {
        if editing {
            StandSetup(profile: $profile) { approved = false; editing = false }
        } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(t("Revisa tu ficha", "Review your listing"))
                        .font(.display(30)).accessibilityAddTraits(.isHeader)
                    Text(t("Comprueba el menú, los precios, el horario y los datos de contacto en ambos idiomas.",
                           "Check your menu, prices, regular hours and contact details in both languages."))
                        .foregroundStyle(Color.slate).font(.callout)
                    OwnerDeskLanguage(previewEnglish: $previewEnglish, english: english)
                    SetupPreview(profile: profile, english: previewEnglish)
                    Button { approved = false; editing = true } label: {
                        Label(t("Editar datos", "Edit details"), systemImage: "pencil")
                            .font(.headline).frame(minHeight: 44)
                    }.accessibilityIdentifier("owner-review-edit")
                    if let issue = profile.problem {
                        Text(issue.message.text(english)).font(.callout.bold()).foregroundStyle(Color.orangeInk)
                    }
                    if allowPrivate {
                        privateCard
                        Text(t("Reactivar por 30 días", "Restore for 30 days"))
                            .font(.display(23)).accessibilityAddTraits(.isHeader)
                    }
                    consent
                    Button {
                        guard approved, profile.ready else { return }
                        submit(profile.normalized)
                    } label: {
                        LargeAction(label: confirmLabel, symbol: "checkmark")
                    }.buttonStyle(.plain)
                        .disabled(!approved || !profile.ready)
                        .opacity(approved && profile.ready ? 1 : 0.5)
                        .accessibilityIdentifier("owner-save")
                }
                .padding(18).contentColumn()
            }
            .onChange(of: allowPrivate) { _, _ in approved = false }
        }
    }

    private var privateCard: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(t("Mantener oculta", "Keep hidden")).font(.display(23)).accessibilityAddTraits(.isHeader)
            Text(t("Guarda los cambios en tu cuenta sin reactivar la ficha. Podrás revisarla y reactivarla más adelante.",
                   "Save changes to your account and keep this listing hidden. You can review and restore it later."))
                .font(.callout).fixedSize(horizontal: false, vertical: true)
            Button {
                guard allowPrivate, profile.ready else { return }
                savePrivate(profile.normalized)
            } label: {
                LargeAction(label: t("Guardar en privado", "Save privately"), symbol: "lock.fill", tint: .mango)
            }
            .buttonStyle(.plain).disabled(!profile.ready).opacity(profile.ready ? 1 : 0.5)
            .accessibilityIdentifier("owner-save-private")
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper(18)
    }

    private var confirmLabel: String {
        if practice {
            return active ? t("Guardar y renovar prueba", "Save and renew test") :
                t("Reactivar prueba", "Restore test listing")
        }
        return active ? t("Guardar y renovar", "Save and renew") : t("Volver a publicar", "Publish again")
    }

    private var consent: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(practice ?
                 t("Prueba privada. Esta ficha no aparecerá en la guía pública.",
                   "Private practice. This listing will stay out of the public guide.") :
                 t("La ficha, los precios y los datos de contacto que incluyas estarán visibles durante 30 días. Puedes retirar la ficha cuando quieras.",
                   "Your listing, prices and any contact details you include will be public for 30 days. You can unlist at any time."))
                .font(.callout).fixedSize(horizontal: false, vertical: true)
            Text(active ?
                 t("Se conservan los avisos vigentes y horarios especiales.",
                   "Current live updates and special hours will carry over.") :
                 t("Después de reactivar, publica un aviso para confirmar que estás abierto.",
                   "After restoring, post an update to confirm you are open."))
                .font(.subheadline).foregroundStyle(Color.slate)
            Toggle(isOn: $approved) {
                Text(practice ?
                     t("Revisé la ficha de prueba.", "I reviewed the practice listing.") :
                     t("Represento al negocio y autorizo la publicación de estos datos.",
                       "I represent this business and authorize publication of these details."))
                    .font(.subheadline.bold()).fixedSize(horizontal: false, vertical: true)
            }.accessibilityIdentifier("owner-consent")
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper(18)
    }
}
