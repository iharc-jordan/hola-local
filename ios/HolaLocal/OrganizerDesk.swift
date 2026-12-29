import SwiftUI

private struct OrganizerConfirmation {
    let title, message, label: String
    let destructive: Bool
    let action: () -> Void
}

private struct OrganizerFailure: LocalizedError {
    let text: String
    var errorDescription: String? { text }
}

@MainActor
struct OrganizerDesk: View {
    let snapshot: DeskSnapshot
    let english: Bool
    let call: ([String: Any]) async throws -> DeskSnapshot
    let update: (DeskSnapshot) -> Void
    let account: () -> Void

    init(snapshot: DeskSnapshot, english: Bool,
         call: @escaping ([String: Any]) async throws -> DeskSnapshot,
         update: @escaping (DeskSnapshot) -> Void, account: @escaping () -> Void) {
        self.snapshot = snapshot
        self.english = english
        self.call = call
        self.update = update
        self.account = account
    }

    private enum Place: String { case home, edit, review, handoff, pending, business, recovery }
    @Environment(\.scenePhase) private var phase
    @State private var place = Place.home
    @State private var latest: DeskSnapshot?
    @State private var profile = SetupProfile.blank()
    @State private var composing = false
    @State private var draftVersion: String?
    @State private var replacement: String?
    @State private var previewEN = false
    @State private var consent = false
    @State private var verified = false
    @State private var recoveryRevision = ""
    @State private var organizerPassword = ""
    @State private var pass: OrganizerPass?
    @State private var pendingVersion = ""
    @State private var businessID = ""
    @State private var publicCheck: Date?
    @State private var query = ""
    @State private var prompt: OrganizerConfirmation?
    @State private var notice = ""
    @State private var warning = ""
    @State private var busy = false
    @State private var sequence = 0
    @State private var operation: Task<Void, Never>?

    private var board: DeskSnapshot { latest ?? snapshot }
    private var practice: Bool { snapshot.practice || board.practice }
    private var pending: [DeskTicket] { board.pending ?? [] }
    private var businesses: [DeskBusiness] { board.businesses ?? [] }
    private var business: DeskBusiness? { businesses.first { $0.id == businessID } }
    private var ticket: DeskTicket? { pending.first { $0.version == pendingVersion } }
    private var watch: String {
        guard phase == .active else { return "" }
        switch place {
        case .handoff: return "pass-" + (pass?.version ?? "")
        case .pending: return "ticket-" + pendingVersion
        case .business: return "business-" + businessID
        case .recovery: return "recovery-" + businessID
        default: return ""
        }
    }

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    var body: some View {
        // Keep the task host stable while swapping the screen inside it.
        VStack(spacing: 0) {
            if place == .edit {
                StandSetup(profile: $profile) {
                    review()
                }
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 17) {
                        if practice { practiceNotice }
                        screen
                    }
                    .padding(.horizontal, 18).padding(.vertical, 16).contentColumn()
                }
                .id(place)
                .scrollDismissesKeyboard(.interactively)
                .refreshable { await refresh() }
            }
        }
        .disabled(busy)
        .safeAreaInset(edge: .top, spacing: 0) { feedback }
        .background(Color.paper.ignoresSafeArea())
        .foregroundStyle(Color.ink)
        .tint(.lagoon)
        .navigationBarTitleDisplayMode(.inline)
        .navigationTitle(practice ? t("Práctica", "Practice") : t("En el puesto", "Organizer"))
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                if place != .home {
                    Button { back() } label: {
                        Image(systemName: "chevron.left").frame(minWidth: 32, minHeight: 40)
                    }
                    .accessibilityLabel(Text(t("Volver", "Back")))
                    .accessibilityIdentifier("organizer-back")
                    .disabled(busy)
                }
            }
        }
        .confirmationDialog(prompt?.title ?? "",
                            isPresented: Binding(get: { prompt != nil }, set: { if !$0 { prompt = nil } }),
                            titleVisibility: .visible, presenting: prompt) { choice in
            Button(choice.label, role: choice.destructive ? .destructive : nil) { choice.action() }
                .accessibilityIdentifier("organizer-confirm")
            Button(t("Volver", "Go back"), role: .cancel) {}
        } message: { choice in
            Text(choice.message)
        }
        .task(id: watch) { await monitor() }
        .onChange(of: snapshot.login) { _, _ in resetSession() }
        .onChange(of: snapshot.practice) { _, _ in resetSession() }
        .onChange(of: phase) { _, value in
            if value != .active { publicCheck = nil }
            if value == .background { organizerPassword = "" }
        }
        .onChange(of: place) { _, next in if next != .recovery { organizerPassword = "" } }
        .onDisappear {
            sequence += 1
            operation?.cancel()
            operation = nil
            busy = false
            publicCheck = nil
            organizerPassword = ""
        }
    }

    @ViewBuilder private var screen: some View {
        switch place {
        case .home: home
        case .edit: EmptyView()
        case .review: reviewPage
        case .handoff:
            if let pass {
                if pass.purpose == "recover" && !mayAssist(pass.id) {
                    assistanceOff
                    refreshButton
                } else { handoff(pass) }
            } else { unavailable }
        case .pending:
            if let ticket { pendingPage(ticket) } else { unavailable }
        case .business:
            if let business { businessPage(business) } else { unavailable }
        case .recovery:
            if let business, business.allowAssist == true { recoveryPage(business) }
            else if business != nil { assistanceOff }
            else { unavailable }
        }
    }

    @ViewBuilder private var feedback: some View {
        if busy {
            ProgressView().frame(maxWidth: .infinity).padding(.vertical, 7)
                .background(Color.cream)
        } else if !warning.isEmpty || !notice.isEmpty {
            HStack(spacing: 10) {
                Label(warning.isEmpty ? notice : warning,
                      systemImage: warning.isEmpty ? "info.circle.fill" : "exclamationmark.circle.fill")
                    .font(.footnote.weight(.semibold))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier(warning.isEmpty ? "organizer-notice" : "organizer-error")
                Spacer(minLength: 0)
                Button { clearFeedback() } label: {
                    Image(systemName: "xmark").frame(width: 44, height: 44)
                }
                .accessibilityLabel(Text(t("Cerrar aviso", "Dismiss message")))
            }
            .foregroundStyle(warning.isEmpty ? Color.ink : Color.orangeInk)
            .padding(.horizontal, 15).padding(.vertical, 4)
            .background(warning.isEmpty ? Color.leaf : Color.sand)
        }
    }

    private var practiceNotice: some View {
        Label(t("Ensayo privado. Usa datos ficticios. Nada se publica.",
                "Private rehearsal. Use fictional details. Nothing is published."), systemImage: "sparkles")
            .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.sand, in: RoundedRectangle(cornerRadius: 14))
            .accessibilityIdentifier("organizer-practice")
    }

    private var refreshButton: some View {
        Button { run { try await sync() } } label: {
            Label(t("Actualizar", "Refresh"), systemImage: "arrow.clockwise")
                .font(.subheadline.bold()).foregroundStyle(Color.lagoon).frame(minHeight: 44)
        }
        .buttonStyle(.plain).accessibilityIdentifier("organizer-refresh")
    }

    private var unavailable: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(t("Este registro ya no está disponible.", "This record is no longer available."))
                .font(.headline)
            Button { goHome() } label: { LargeAction(label: t("Volver al inicio", "Back to organizer")) }
                .buttonStyle(.plain)
        }
    }

    private var home: some View {
        VStack(alignment: .leading, spacing: 19) {
            HStack {
                Button { account() } label: {
                    Label(t("Mi cuenta", "My account"), systemImage: "person.crop.circle")
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon).frame(minHeight: 44)
                }
                .buttonStyle(.plain).accessibilityIdentifier("organizer-account")
                Spacer()
                refreshButton
            }
            VStack(alignment: .leading, spacing: 11) {
                Text(t("Alta en persona", "At the stand")).font(.display(32)).accessibilityAddTraits(.isHeader)
                Text(t("Armen el menú juntos. La persona responsable activa su cuenta desde su teléfono.",
                       "Build the menu together. The owner activates their own account on their phone."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                Button { beginNew() } label: {
                    LargeAction(label: t("Agregar negocio", "Add a business"), symbol: "plus")
                }
                .buttonStyle(.plain).accessibilityIdentifier("organizer-new")
                if composing {
                    Button { clearFeedback(); place = .edit } label: {
                        Label(t("Seguir editando en este teléfono", "Continue editing on this phone"),
                              systemImage: "pencil")
                            .font(.subheadline.bold()).frame(minHeight: 44)
                    }.accessibilityIdentifier("organizer-continue")
                    Text(t("Los cambios sin guardar se pierden al cerrar.",
                           "Unsaved edits disappear when you close.")).font(.footnote).foregroundStyle(Color.slate)
                }
            }
            if let draft = board.draft, draft.updated.addingTimeInterval(48 * 3600) > Date() {
                draftCard(draft)
            }
            if !pending.isEmpty {
                Text(t("Esperando al negocio", "Waiting for owners"))
                    .font(.display(23)).accessibilityAddTraits(.isHeader)
                ForEach(pending, id: \.version) { record in
                    Button {
                        clearFeedback()
                        pendingVersion = record.version
                        place = .pending
                    } label: {
                        row(name: record.profile.name, art: record.profile.art,
                            subtitle: record.expired == true ? t("QR vencido · Retomar","QR expired · Resume") :
                                        (record.purpose == "recover" ? t("Recuperación", "Recovery") :
                                        t("Alta", "New account")) + " · " + t("vence ", "expires ") +
                                        Regional.string(record.ends, en: english, clock: true))
                    }
                    .buttonStyle(.plain).accessibilityIdentifier("organizer-pending-" + record.id)
                }
            }
            directory
        }
    }

    private var directory: some View {
        let words = query.terms
        let results = businesses.filter { entry in
            words.allSatisfy { entry.name.folded.contains($0) }
        }
        return VStack(alignment: .leading, spacing: 12) {
            Text(t("Negocios", "Businesses")).font(.display(23)).accessibilityAddTraits(.isHeader)
            if businesses.count > 5 || !query.isEmpty {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundStyle(Color.slate)
                    TextField(t("Buscar por nombre", "Search by name"), text: $query)
                        .autocorrectionDisabled().submitLabel(.search)
                        .accessibilityIdentifier("organizer-search")
                    if !query.isEmpty {
                        Button { query = "" } label: { Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44) }
                            .accessibilityLabel(Text(t("Borrar búsqueda", "Clear search")))
                    }
                }
                .padding(.horizontal, 12).frame(minHeight: 48).borderPaper(15)
            }
            if results.isEmpty {
                Text(businesses.isEmpty ?
                     t("Aquí aparecerán los negocios cuando activen su cuenta.",
                       "Businesses will appear here after their owners activate an account.") :
                     t("No hay coincidencias.", "No matching businesses."))
                    .font(.subheadline).foregroundStyle(Color.slate)
            }
            ForEach(results, id: \.id) { entry in
                Button { openBusiness(entry.id) } label: {
                    row(name: entry.name, art: entry.art, subtitle: state(entry))
                }
                .buttonStyle(.plain).accessibilityIdentifier("organizer-business-" + entry.id)
            }
        }
    }

    private func row(name: String, art: String, subtitle: String, actionable: Bool = true) -> some View {
        HStack(spacing: 12) {
            Artwork(name: art).frame(width: 63, height: 60).clipShape(RoundedRectangle(cornerRadius: 13))
            VStack(alignment: .leading, spacing: 5) {
                Text(name).font(.headline)
                Text(subtitle).font(.footnote).foregroundStyle(Color.slate)
            }
            Spacer(minLength: 0)
            if actionable { Image(systemName: "chevron.right").foregroundStyle(Color.lagoon) }
        }
        .multilineTextAlignment(.leading).padding(11).borderPaper(17).contentShape(Rectangle())
    }

    private func draftCard(_ draft: DeskDraft) -> some View {
        let until = draft.updated.addingTimeInterval(48 * 3600)
        return VStack(alignment: .leading, spacing: 9) {
            Label(t("BORRADOR PRIVADO", "PRIVATE DRAFT"), systemImage: "icloud")
                .font(.caption.bold()).tracking(1.1).foregroundStyle(Color.lagoon)
            Text(draft.profile.name).font(.headline)
            Text(t("Disponible con esta cuenta hasta ", "Available on this account until ") +
                 Regional.string(until, en: english) + " · " + Regional.string(until, en: english, clock: true) +
                 t(" en Playa.", " in Playa.")).font(.footnote).foregroundStyle(Color.slate)
            HStack {
                Button { resume(draft) } label: {
                    Label(t("Continuar", "Resume"), systemImage: "pencil")
                        .font(.headline).foregroundStyle(Color.lagoon).frame(minHeight: 44)
                }.accessibilityIdentifier("organizer-draft-resume")
                Spacer()
                Button { clearDraft(draft) } label: {
                    Label(t("Borrar", "Delete"), systemImage: "trash")
                        .font(.subheadline.bold()).foregroundStyle(Color.orangeInk).frame(minHeight: 44)
                }.accessibilityIdentifier("organizer-draft-clear")
            }.buttonStyle(.plain)
        }.padding(16).borderPaper()
    }

    private var reviewPage: some View {
        VStack(alignment: .leading, spacing: 15) {
            Text(t("Revisen la ficha", "Review together")).font(.display(29)).accessibilityAddTraits(.isHeader)
            Text(t("Revisen precios, horarios, referencias y datos de contacto en los dos idiomas.",
                   "Check prices, hours, directions and contact details in both languages."))
                .font(.subheadline).foregroundStyle(Color.slate)
            Picker(t("Vista previa", "Preview language"), selection: $previewEN) {
                Text("Español").tag(false)
                Text("English").tag(true)
            }
            .pickerStyle(.segmented).accessibilityIdentifier("organizer-preview-language")
            SetupPreview(profile: profile, english: previewEN)
            Button { clearFeedback(); consent = false; place = .edit } label: {
                Label(t("Corregir datos", "Edit details"), systemImage: "pencil")
                    .font(.headline).foregroundStyle(Color.lagoon).frame(minHeight: 44)
            }
            .buttonStyle(.plain).accessibilityIdentifier("organizer-edit")
            if replacement != nil {
                Label(t("Al generar otro QR, el enlace y PIN anteriores dejan de funcionar.",
                        "Generating another QR invalidates the previous link and PIN."), systemImage: "arrow.triangle.2.circlepath")
                    .font(.footnote.bold()).foregroundStyle(Color.orangeInk)
            }
            if !practice {
                Text(t("La ficha y los datos de contacto serán públicos solo si el negocio acepta en su teléfono. Puede ocultarla cuando quiera. Se requiere una revisión cada 30 días.",
                       "The listing and contact details go public only if the owner accepts on their phone. They can hide it anytime. A review is required every 30 days."))
                    .font(.subheadline).foregroundStyle(Color.slate)
            }
            Button { consent.toggle() } label: {
                HStack(alignment: .top, spacing: 12) {
                    Image(systemName: consent ? "checkmark.square.fill" : "square")
                        .font(.title2).foregroundStyle(Color.lagoon).accessibilityHidden(true)
                    Text(practice ? t("Revisé el ejemplo y quiero ensayar el alta.",
                                      "I reviewed the sample and want to practice enrollment.") :
                         t("Verifiqué en persona quién administra el negocio. Revisamos la ficha y autorizó preparar el acceso.",
                           "I verified the owner in person. We reviewed the listing and they authorized this handoff."))
                        .font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
                        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(15).borderPaper(16).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(consent ? t("Confirmado", "Confirmed") : t("Sin confirmar", "Not confirmed"))
            .accessibilityAddTraits(consent ? [.isSelected] : [])
            .accessibilityIdentifier("organizer-consent")
            Button { issue() } label: {
                LargeAction(label: t("Generar QR privado", "Create private QR"), symbol: "lock.fill")
            }
            .buttonStyle(.plain).disabled(!consent || !profile.ready).opacity(consent && profile.ready ? 1 : 0.55)
            .accessibilityIdentifier("organizer-issue")
            if replacement == nil {
                Divider()
                Button { askToSave() } label: {
                    Label(t("Guardar borrador por 48 horas", "Save draft for 48 hours"), systemImage: "icloud.and.arrow.up")
                        .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.plain).disabled(!profile.ready).accessibilityIdentifier("organizer-draft-save")
                Text(t("Solo en tu cuenta. Continúa en otro dispositivo sin publicar.",
                       "Private to your account. Continue on another device without publishing."))
                    .font(.footnote).foregroundStyle(Color.slate)
            }
        }
    }

    private func handoff(_ link: OrganizerPass) -> some View {
        VStack(alignment: .leading, spacing: 13) {
            OrganizerPrivateCode(pass: link, english: english).id(link.version)
            HStack {
                refreshButton
                Spacer()
                Text(t("Se actualiza solo", "Checks automatically")).font(.caption).foregroundStyle(Color.slate)
            }
            ticketOptions(id: link.id, version: link.version, purpose: link.purpose, copy: link.profile)
        }
    }

    private func pendingPage(_ ticket: DeskTicket) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(ticket.profile.name).font(.display(28)).accessibilityAddTraits(.isHeader)
            OrganizerCountdown(ends: ticket.ends, english: english)
            Text(ticket.purpose == "recover" ? t("Recuperación de acceso", "Account recovery") :
                    t("Activación pendiente", "Activation pending")).font(.headline)
            if ticket.purpose != "recover" || mayAssist(ticket.id) {
                Text(t("El QR y el PIN originales no se guardan. Para continuar aquí, verifica en persona quién administra el negocio y genera otro código.",
                       "The original QR and PIN are not saved. To continue here, verify the owner in person and issue a new code."))
                    .font(.subheadline).foregroundStyle(Color.slate)
            }
            Text(t("Usuario", "Username") + " · " + ticket.login).font(.callout.bold())
            ticketOptions(id: ticket.id, version: ticket.version, purpose: ticket.purpose, copy: ticket.profile)
            refreshButton
        }
    }

    private func ticketOptions(id: String, version: String, purpose: String, copy: SetupProfile) -> some View {
        VStack(spacing: 6) {
            if purpose != "recover" || mayAssist(id) {
                Button {
                    if purpose == "recover" {
                        startRecovery(id)
                    } else {
                        replaceWork {
                            profile = copy
                            replacement = version
                            draftVersion = nil
                            composing = true
                            pass = nil
                            review()
                        }
                    }
                } label: {
                    Label(t("Generar otro código", "Issue another code"), systemImage: "arrow.triangle.2.circlepath")
                        .font(.headline).foregroundStyle(Color.lagoon)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(Color.leaf, in: RoundedRectangle(cornerRadius: 16))
                }.accessibilityIdentifier("organizer-reissue")
            } else { assistanceOff }
            Button { askToCancel(version) } label: {
                Label(t("Cancelar acceso pendiente", "Cancel pending access"), systemImage: "xmark.circle")
                    .font(.subheadline.bold()).foregroundStyle(Color.orangeInk)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }.accessibilityIdentifier("organizer-cancel")
        }.buttonStyle(.plain)
    }

    private func state(_ entry: DeskBusiness) -> String {
        if entry.state == "withdrawn" { return t("Oculto", "Hidden") }
        if entry.state != "active" || entry.expiresAt <= Date() { return t("Revisión pendiente", "Review due") }
        return practice ? t("Solo práctica", "Practice only") : t("Publicado", "Published")
    }

    private func mayAssist(_ id: String) -> Bool {
        businesses.contains { $0.id == id && $0.allowAssist == true }
    }

    private var assistanceOff: some View {
        Label(t("El negocio no activó la recuperación en persona.",
                "The owner has not enabled in-person recovery."), systemImage: "lock.fill")
            .font(.subheadline).foregroundStyle(Color.slate)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityIdentifier("organizer-assist-off")
    }

    private func businessPage(_ entry: DeskBusiness) -> some View {
        let active = entry.state == "active" && entry.expiresAt > Date()
        return VStack(alignment: .leading, spacing: 15) {
            Text(entry.name).font(.display(30)).accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier("organizer-business-name")
            Label(state(entry), systemImage: active && !practice ? "checkmark.circle.fill" : "eye.slash")
                .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
            if active && !practice {
                if let publicCheck {
                    OrganizerCustomerCode(business: entry, english: english, practice: practice, confirmed: publicCheck)
                        .id(entry.id)
                } else {
                    Text(t("Actualiza para comprobar que la ficha sigue pública y mostrar el QR.",
                           "Refresh to confirm the listing is still public and show its QR."))
                        .font(.subheadline).foregroundStyle(Color.slate)
                }
                Text(t("Próxima revisión", "Review due") + " · " + Regional.string(entry.expiresAt, en: english))
                    .font(.footnote).foregroundStyle(Color.slate)
            } else if practice && active {
                Text(t("En el teléfono del negocio, abre QR de prueba para ver el menú en otro dispositivo. No aparece en el directorio.",
                       "On the owner’s phone, open the test QR to try the menu on another device. It stays off the directory."))
                    .font(.callout)
            } else if !active {
                Text(t("El menú no aparece en el directorio. El negocio puede revisarlo desde su cuenta.",
                       "The menu is outside the directory. The owner can review it in their account."))
                    .font(.subheadline).foregroundStyle(Color.slate)
            }
            refreshButton
            Divider()
            Text(t("Ayuda en persona", "In-person help")).font(.display(23))
            if entry.allowAssist == true {
                Button { startRecovery(entry.id) } label: {
                    Label(t("Recuperar acceso del negocio", "Help the owner regain access"), systemImage: "key")
                        .font(.headline).foregroundStyle(Color.lagoon)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(Color.leaf, in: RoundedRectangle(cornerRadius: 16))
                }
                .buttonStyle(.plain).accessibilityIdentifier("organizer-assist")
            } else { assistanceOff }
            if active {
                Button { askToHide(entry) } label: {
                    Label(t("Ocultar a petición del negocio", "Hide at the owner’s request"), systemImage: "eye.slash")
                        .font(.subheadline.bold()).foregroundStyle(Color.orangeInk).frame(minHeight: 44)
                }
                .buttonStyle(.plain).accessibilityIdentifier("organizer-hide")
            }
        }
    }

    private func recoveryPage(_ entry: DeskBusiness) -> some View {
        let ready = verified && !organizerPassword.isEmpty && entry.allowAssist == true &&
            entry.version == recoveryRevision
        return VStack(alignment: .leading, spacing: 15) {
            Text(t("Recuperar acceso", "Recover access")).font(.display(29)).accessibilityAddTraits(.isHeader)
            row(name: entry.name, art: entry.art, subtitle: entry.id, actionable: false)
                .accessibilityIdentifier("organizer-recovery-business")
            Text(t("Confirma que es el negocio correcto y que la persona está autorizada para administrarlo. Si hay dudas, detente.",
                   "Check that this is the right business and this person can manage it. Stop if you are unsure."))
                .font(.headline)
            Text(t("El nuevo QR reemplaza el QR de recuperación anterior. Al recuperar la cuenta se cierran las demás sesiones y se desactiva esta ayuda. El menú conserva su visibilidad.",
                   "A new QR replaces the previous recovery QR. Completing recovery signs out other sessions and turns off this option. Menu visibility stays the same."))
                .font(.subheadline).foregroundStyle(Color.slate)
            Toggle(isOn: $verified) {
                Text(practice ? t("He revisado el negocio de prueba.", "I checked the practice business.") :
                     t("Verifiqué en persona que administra este negocio y me pidió recuperar el acceso.",
                       "I verified this owner in person and they asked to recover access."))
                    .font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
            }
            .padding(15).borderPaper(16).accessibilityIdentifier("organizer-verified")
            VStack(alignment: .leading, spacing: 8) {
                Text(t("Tu contraseña actual de organizador", "Your current organizer password"))
                    .font(.subheadline.bold())
                SecureField(t("Contraseña de organizador", "Organizer password"), text: $organizerPassword)
                    .textContentType(.password).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .padding(.horizontal, 14).padding(.vertical, 12)
                    .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading).borderPaper(14)
                    .privacySensitive().accessibilityIdentifier("organizer-assist-current")
                Text(t("Nunca pidas la contraseña del negocio.", "Never ask for the owner’s password."))
                    .font(.footnote).foregroundStyle(Color.slate)
            }
            Button { assist(entry) } label: {
                LargeAction(label: t("Generar QR de recuperación", "Create recovery QR"), symbol: "key")
            }
            .buttonStyle(.plain).disabled(!ready).opacity(ready ? 1 : 0.55)
            .accessibilityIdentifier("organizer-recover")
        }
    }


    private func resetSession() {
        sequence += 1
        operation?.cancel()
        operation = nil
        busy = false
        latest = nil
        prompt = nil
        organizerPassword = ""
        query = ""
        clearWork()
        goHome()
    }

    private func clearFeedback() {
        notice = ""
        warning = ""
    }

    private func goHome() {
        clearFeedback()
        place = .home
        consent = false
        verified = false
        pass = nil
        publicCheck = nil
    }

    private func back() {
        clearFeedback()
        switch place {
        case .review:
            consent = false
            place = .edit
        case .recovery:
            verified = false
            openBusiness(businessID)
        case .handoff:
            goHome()
            run { try await sync() }
        default:
            goHome()
        }
    }

    private func replaceWork(_ start: @escaping () -> Void) {
        guard composing else { start(); return }
        prompt = OrganizerConfirmation(
            title: t("¿Reemplazar los cambios sin guardar?", "Replace your unsaved edits?"),
            message: t("Perderás lo que solo está en este teléfono. El borrador guardado no cambia.",
                       "Edits only on this phone will be lost. The saved draft stays unchanged."),
            label: t("Reemplazar", "Replace"), destructive: true, action: start)
    }

    private func beginNew() {
        replaceWork {
            clearFeedback()
            profile = .blank()
            composing = true
            replacement = nil
            draftVersion = board.draft?.version
            place = .edit
        }
    }

    private func resume(_ draft: DeskDraft) {
        guard draft.updated.addingTimeInterval(48 * 3600) > Date() else {
            run { try await sync() }
            return
        }
        replaceWork {
            clearFeedback()
            profile = draft.profile
            composing = true
            replacement = nil
            draftVersion = draft.version
            place = .edit
        }
    }

    private func clearWork() {
        profile = .blank()
        draftVersion = nil
        composing = false
        replacement = nil
        consent = false
    }

    private func review() {
        clearFeedback()
        previewEN = false
        consent = false
        place = .review
    }

    private func openBusiness(_ id: String) {
        clearFeedback()
        publicCheck = nil
        businessID = id
        place = .business
    }

    private func startRecovery(_ id: String) {
        guard let record = businesses.first(where: { $0.id == id }), record.allowAssist == true else {
            warning = t("Actualiza los negocios antes de continuar.", "Refresh the business list to continue.")
            return
        }
        clearFeedback()
        publicCheck = nil
        businessID = id
        pass = nil
        verified = false
        organizerPassword = ""
        recoveryRevision = record.version
        place = .recovery
    }

    private func encoded(_ value: SetupProfile) throws -> [String: Any] {
        let copy = value.normalized
        if let problem = copy.problem { throw OrganizerFailure(text: problem.message.text(english)) }
        let data = try JSONEncoder().encode(copy)
        guard let body = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw OrganizerFailure(text: t("Revisa la ficha.", "Check the listing."))
        }
        return body
    }

    private func askToSave() {
        guard profile.ready, replacement == nil else { return }
        let version = draftVersion
        let reviewCopy = profile.normalized
        let old = board.draft
        let replacing = old != nil && old?.profile.id != reviewCopy.id
        let existing = old?.profile.name ?? ""
        let message = t("Con permiso del negocio, guarda esta ficha privada en tu cuenta por 48 horas. Solo hay espacio para un borrador.",
                        "With the owner’s permission, save this private listing in your account for 48 hours. Your account holds one draft.")
        prompt = OrganizerConfirmation(
            title: replacing ? t("¿Reemplazar el borrador de ", "Replace the draft for ") + existing + "?" :
                t("¿Guardar en tu cuenta?", "Save to your account?"),
            message: message, label: t("Guardar", "Save"), destructive: replacing) {
            run {
                var body: [String: Any] = ["action": "draft", "profile": try encoded(reviewCopy)]
                if let version { body["version"] = version }
                _ = try await call(body)
                try Task.checkCancellation()
                clearWork()
                goHome()
                notice = t("Borrador guardado. Puedes seguir en otro dispositivo.",
                           "Draft saved. Continue on another device.")
                try await sync()
            }
        }
    }

    private func clearDraft(_ draft: DeskDraft) {
        prompt = OrganizerConfirmation(
            title: t("¿Borrar el borrador privado?", "Delete the private draft?"),
            message: draft.profile.name + t(" se quitará de tu cuenta en todos tus dispositivos.",
                                           " will be removed from your account on all devices."),
            label: t("Borrar borrador", "Delete draft"), destructive: true) {
            run {
                _ = try await call(["action": "draft", "clear": true, "version": draft.version])
                try Task.checkCancellation()
                if draftVersion == draft.version { draftVersion = nil }
                notice = t("Borrador borrado.", "Draft deleted.")
                try await sync()
            }
        }
    }

    private func issue() {
        guard consent, profile.ready else { return }
        let copy = profile.normalized
        let replacing = replacement
        run {
            var body: [String: Any] = ["action": "issue", "profile": try encoded(copy),
                                        "approve": true, "terms": "in-person-v1"]
            if let replacing { body["replace"] = replacing }
            if board.draft?.profile.id == copy.id, let draftVersion { body["draftVersion"] = draftVersion }
            try await generate(body, id: copy.id, purpose: "create")
        }
    }

    private func assist(_ entry: DeskBusiness) {
        guard !busy, place == .recovery, verified, !organizerPassword.isEmpty, entry.id == businessID,
              entry.allowAssist == true, business?.allowAssist == true,
              entry.version == recoveryRevision, business?.version == recoveryRevision else {
            verified = false
            organizerPassword = ""
            return
        }
        let credential = organizerPassword
        organizerPassword = ""
        run {
            let body: [String: Any] = ["action": "assist", "id": entry.id, "version": entry.version,
                                        "approve": true, "terms": "in-person-v1", "current": credential]
            try await generate(body, id: entry.id, purpose: "recover")
        }
    }

    private func generate(_ body: [String: Any], id: String, purpose: String) async throws {
        let issued = try await call(body)
        try Task.checkCancellation()
        guard let code = OrganizerPass(issued, id: id, purpose: purpose),
              purpose != "create" || code.profile == profile.normalized else {
            throw OrganizerFailure(text: t("No se pudo mostrar el código. Actualiza las altas pendientes.",
                                           "The code could not be displayed. Refresh pending handoffs."))
        }
        if purpose == "create" { clearWork() }
        verified = false
        pass = code
        place = .handoff
        // Only a new, authenticated "me" snapshot can leave this screen.
        // The response from issue/assist contains a private PIN and token.
        try await sync()
    }

    private func askToCancel(_ version: String) {
        prompt = OrganizerConfirmation(
            title: t("¿Cancelar este acceso?", "Cancel this handoff?"),
            message: t("El enlace y el PIN dejarán de funcionar. El negocio conservará su cuenta si ya la tiene.",
                       "The link and PIN will stop working. An existing account is unaffected."),
            label: t("Cancelar acceso", "Cancel handoff"), destructive: true) {
            run {
                _ = try await call(["action": "cancel", "version": version])
                try Task.checkCancellation()
                if replacement == version { clearWork() }
                goHome()
                notice = t("Código cancelado.", "Code canceled.")
                try await sync()
            }
        }
    }

    private func askToHide(_ entry: DeskBusiness) {
        prompt = OrganizerConfirmation(
            title: t("¿Ocultar este negocio?", "Hide this business?"),
            message: entry.name + t(" saldrá del directorio y se cancelarán sus códigos de acceso pendientes. Confirma que te lo pidió la persona responsable.",
                                    " will leave the directory and pending access codes will be canceled. Confirm the owner asked you to do this."),
            label: t("Sí, me lo pidió", "Yes, the owner asked"), destructive: true) {
            run {
                publicCheck = nil
                _ = try await call(["action": "hide", "id": entry.id, "version": entry.version, "confirm": true])
                try Task.checkCancellation()
                goHome()
                notice = t("Negocio oculto.", "Business hidden.")
                try await sync()
            }
        }
    }

    // Keep polling separate from user actions. A late response from an old poll
    // must never put a canceled code, an old draft, or a hidden business back.
    private func run(_ action: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        sequence += 1
        busy = true
        clearFeedback()
        operation = Task { @MainActor in
            defer {
                if !Task.isCancelled {
                    busy = false
                    operation = nil
                }
            }
            do { try await action() }
            catch {
                if !Task.isCancelled {
                    publicCheck = nil
                    warning = error.localizedDescription
                }
            }
        }
    }

    private func refresh() async {
        guard !busy else { return }
        do { try await sync() }
        catch {
            if !Task.isCancelled && !busy {
                publicCheck = nil
                warning = error.localizedDescription
            }
        }
    }

    private func monitor() async {
        let current = watch
        guard !current.isEmpty else { return }
        while !Task.isCancelled && current == watch {
            await refresh()
            if Task.isCancelled || watch != current { return }
            do { try await Task.sleep(for: .seconds(place == .business || place == .recovery ? 20 : 6)) }
            catch { return }
        }
    }

    private func sync() async throws {
        try Task.checkCancellation()
        sequence += 1
        let request = sequence
        let next = try await call(["action": "me"])
        try Task.checkCancellation()
        guard request == sequence else { return }
        guard next.role == "organizer", next.login == snapshot.login,
              next.practice == snapshot.practice, next.pin == nil, next.token == nil else {
            throw OrganizerFailure(text: t("Vuelve a iniciar sesión en tu cuenta.", "Sign in to your account again."))
        }
        let previous = ticket
        latest = next
        update(next)
        warning = ""
        if place == .business {
            confirmPublic(next, id: businessID)
        } else if place == .recovery {
            guard let record = next.businesses?.first(where: { $0.id == businessID }),
                  record.allowAssist == true else {
                verified = false
                organizerPassword = ""
                openBusiness(businessID)
                return
            }
            if record.version != recoveryRevision {
                verified = false
                organizerPassword = ""
                recoveryRevision = record.version
                notice = t("La ficha cambió. Vuelve a verificar al negocio.", "The listing changed. Verify the owner again.")
            }
        } else if place == .handoff, let pass {
            checkTicket(next, id: pass.id, version: pass.version, purpose: pass.purpose, copy: pass.profile)
        } else if place == .pending, let previous {
            checkTicket(next, id: previous.id, version: previous.version, purpose: previous.purpose, copy: previous.profile)
        }
    }

    private func confirmPublic(_ next: DeskSnapshot, id: String) {
        publicCheck = nil
        guard phase == .active, !snapshot.practice, !next.practice,
              let record = next.businesses?.first(where: { $0.id == id }),
              record.state == "active", record.expiresAt > Date() else { return }
        publicCheck = Date()
    }

    private func checkTicket(_ next: DeskSnapshot, id: String, version: String,
                             purpose: String, copy: SetupProfile) {
        let queue = next.pending ?? []
        if let dead = queue.first(where: { $0.version == version && $0.expired == true }) {
            pass = nil
            pendingVersion = dead.version
            place = .pending
            notice = t("El QR venció. Puedes retomar la ficha hasta 48 horas después del primer intento.",
                       "QR expired. Resume the listing up to 48 hours from issue.")
            return
        }
        guard !queue.contains(where: { $0.version == version }),
              next.pending != nil || next.businesses?.contains(where: { $0.id == id }) == true else { return }
        pass = nil
        prompt = nil
        if let renewed = queue.first(where: { $0.id == id }) {
            pendingVersion = renewed.version
            place = .pending
            notice = t("Otro código reemplazó al anterior.", "Another code replaced this one.")
        } else if next.businesses?.contains(where: { $0.id == id }) == true {
            openBusiness(id)
            confirmPublic(next, id: id)
            if purpose == "create" {
                notice = practice ? t("Cuenta de práctica activada.", "Practice account activated.") :
                    t("El negocio activó su cuenta.", "The owner activated their account.")
            } else {
                // Expiry, cancellation and successful recovery all remove a ticket.
                notice = t("El código ya no está activo. Confirma en el teléfono del negocio si recuperó el acceso.",
                           "The code is no longer active. Check the owner’s phone to confirm they regained access.")
            }
        } else {
            goHome()
            if purpose == "create" && !composing {
                profile = copy
                composing = true
                replacement = nil
                draftVersion = next.draft?.version
            }
            notice = t("El código dejó de estar activo. Confirma el estado con el negocio.",
                       "The code is no longer active. Check with the owner.")
        }
    }
}
