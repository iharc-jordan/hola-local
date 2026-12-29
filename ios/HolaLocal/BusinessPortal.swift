import SwiftUI

private enum DeskPlace { case start, login, activate, reset, account, security, backup, remove, recovery, board, practice, assistance }

struct BusinessPortal: View {
    @EnvironmentObject private var market: MarketStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @StateObject private var service = DeskService()
    @State private var place: DeskPlace = .start
    @State private var working = false
    @State private var message = ""
    @State private var username = ""
    @State private var password = ""
    @State private var repeated = ""
    @State private var current = ""
    @State private var code = ""
    @State private var backup = ""
    @State private var saved = false
    @State private var remember = true
    @State private var confirming = false
    private enum PermissionState { case loading, ready, unavailable }
    @State private var permissionState: PermissionState = .loading
    @State private var permissionQuery: UUID?
    @FocusState private var focused: Field?

    private enum Field: Hashable { case name, current, password, repeatPassword, code }
    private func t(_ es: String, _ en: String) -> String { market.t(es,en) }
    private var signedIn: Bool { service.account != nil }
    private var mainPlace: DeskPlace { signedIn ? .board : .login }
    private var title: String {
        switch place {
        case .login, .board, .start: return t("Mi negocio","My business")
        case .practice: return t("Ejemplo","Example")
        case .account: return t("Mi cuenta","My account")
        case .activate: return t("Organizador","Organizer")
        case .reset: return t("Recuperar acceso","Recover access")
        case .assistance: return t("Recuperación en persona","In-person recovery")
        case .backup,.recovery: return t("Recuperación","Recovery")
        case .remove: return t("Eliminar cuenta","Delete account")
        case .security: return t("Contraseña","Password")
        }
    }
    private var canReturn: Bool { ![.board,.login,.start,.recovery].contains(place) }
    private var cancelTarget: DeskPlace { [.security,.backup,.remove,.assistance].contains(place) ? .account : mainPlace }
    private var assistanceOwner: DeskSnapshot? {
        guard let owner = service.account, owner.role == "owner",
              owner.hasSponsor == true || owner.allowAssist == true else { return nil }
        return owner
    }

    var body: some View {
        NavigationStack {
            Group {
                if place == .board, let board = service.account {
                    if board.role == "organizer" {
                        OrganizerDesk(snapshot: board, english: market.en, call: request,
                                      update: apply, account: { move(.account) })
                    } else {
                        OwnerDesk(snapshot: board, english: market.en, call: request,
                                  update: apply, account: { move(.account) })
                    }
                } else if place == .practice {
                    PracticeBusiness()
                } else {
                    ScrollView {
                        VStack(alignment:.leading,spacing:16) {
                            if !message.isEmpty {
                                Label(message,systemImage:"info.circle")
                                    .font(.subheadline.weight(.medium))
                                    .padding(12).frame(maxWidth:.infinity,alignment:.leading)
                                    .background(Color.mango.opacity(0.28),in: RoundedRectangle(cornerRadius:14))
                                    .accessibilityIdentifier("desk-error")
                            }
                            portalContent
                            if working { ProgressView().frame(maxWidth:.infinity) }
                        }.padding(20).contentColumn().foregroundStyle(Color.ink)
                    }
                    .id(place)
                    .disabled(working)
                    .scrollDismissesKeyboard(.interactively)
                }
            }
            .background(Color.paper.ignoresSafeArea())
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if canReturn {
                    ToolbarItem(placement:.topBarLeading) {
                        Button { move(cancelTarget) } label: {
                            Label(t("Volver","Back"),systemImage:"chevron.backward")
                        }.disabled(working).accessibilityIdentifier("desk-back")
                    }
                }
                if place != .recovery {
                    ToolbarItem(placement:.topBarTrailing) {
                        Button { dismiss() } label: { Image(systemName:"xmark.circle.fill").font(.title3) }
                            .accessibilityIdentifier("dismiss-sheet")
                            .accessibilityLabel(t("Cerrar","Close")).disabled(working)
                    }
                }
                if focused != nil {
                    ToolbarItemGroup(placement:.keyboard) {
                        Spacer()
                        Button(t("Listo","Done")) { focused=nil }.accessibilityIdentifier("desk-done")
                    }
                }
            }
            .confirmationDialog(t("¿Eliminar tu cuenta para siempre?","Permanently delete your account?"),
                                isPresented:$confirming,titleVisibility:.visible) {
                Button(t("Eliminar mi cuenta","Delete my account"),role:.destructive) { remove() }
                    .accessibilityIdentifier("desk-confirm-delete")
                Button(t("Cancelar","Cancel"),role:.cancel) {}
            }
        }
        .interactiveDismissDisabled(working || place == .recovery)
        .overlay {
            if phase != .active && place != .practice {
                ZStack { Color.paper.ignoresSafeArea()
                    Label("Hola Local",systemImage:"lock.fill").font(.display(26))
                }.accessibilityHidden(true)
            }
        }
        .task {
            guard place == .start else { return }
            if service.hasSession { reload() } else { move(.login) }
        }
        .onChange(of:service.needsLogin) { _, needed in
            if needed {
                move(.login)
                message=t("Tu sesión terminó. Vuelve a entrar.","Your session ended. Sign in again.")
                service.needsLogin=false
            }
        }
        .task(id: permissionQuery) {
            if let id = permissionQuery { await readPermission(id) }
        }
        .onChange(of: phase) { _, next in
            guard place == .account || place == .assistance else { return }
            if next == .background {
                focused = nil
                current = ""
                permissionQuery = nil
                permissionState = .loading
            } else if next == .active, permissionQuery == nil, service.account?.role == "owner" {
                permissionQuery = UUID()
            }
        }
        .onDisappear { if place == .assistance { current = "" } }
    }

    @ViewBuilder private var portalContent: some View {
        switch place {
        case .start: Text(t("Cargando tu panel…","Opening your dashboard…"))
        case .login: signIn
        case .account: management
        case .assistance:
            if permissionState != .ready {
                permissionCheck
            } else if let owner = assistanceOwner {
                assistance(owner)
            } else {
                Text(t("Ya no tienes un organizador asignado.", "Your account no longer has an assigned organizer."))
            }
        case .activate,.security,.reset,.backup,.remove: credentials
        case .recovery: backupScreen
        default: EmptyView()
        }
    }

    @ViewBuilder private var signIn: some View {
        Text(t("Tu negocio, al día","Run your business")).font(.display(31)).accessibilityAddTraits(.isHeader)
        Text(t("Actualiza el menú, abre tu puesto y registra tus ventas.","Update your menu, open your stand and record sales."))
        if service.hasSession {
            Button { reload() } label: {
                LargeAction(label:t("Volver a intentar","Try again"),symbol:"arrow.clockwise")
            }
            Button(t("Quitar el acceso de este teléfono","Remove access from this phone")) {
                service.forget();move(.login)
            }.frame(minHeight:44)
        } else {
            usernameField
            currentField
            rememberToggle
            Button { authenticate() } label: {
                LargeAction(label:t("Entrar","Sign in"),symbol:"person.crop.circle")
            }.accessibilityIdentifier("desk-sign-in").disabled(username.trimmedDesk.isEmpty || current.isEmpty)
            HStack {
                Button(t("Recuperar acceso","Recover access")) { move(.reset) }
                    .accessibilityIdentifier("desk-reset")
                Spacer()
                Button(t("Ver ejemplo","Try example")) { move(.practice) }
                    .accessibilityIdentifier("desk-practice")
            }.font(.subheadline.bold()).frame(minHeight:44)
            Divider()
            Text(t("¿Primera visita?","First visit?")).font(.display(23))
            Text(t("Si eres la persona dueña, escanea el QR privado con la cámara de tu teléfono y elige tu contraseña.",
                   "Owners can scan the private QR with the phone camera and choose their own password."))
                .font(.callout)
            Button { move(.activate) } label: {
                LargeAction(label:t("Activar acceso de organizador","Activate organizer access"),symbol:"person.badge.key",tint:.mango)
            }.accessibilityIdentifier("desk-activate")
        }
        Link(destination:market.config.manage(english:market.en)) {
            Label(t("Abrir en el navegador","Open in browser"),systemImage:"safari").frame(minHeight:44)
        }
        Link(destination:market.config.menuTool(english:market.en)) {
            Label(t("Crear un menú gratis sin cuenta","Make a free menu without an account"),systemImage:"menucard")
                .frame(minHeight:44)
        }
    }

    private var usernameField: some View {
        VStack(alignment:.leading,spacing:6) {
            Text(t("Usuario","Username")).font(.subheadline.bold())
            TextField(t("Tu usuario","Your username"),text:$username)
                .textContentType(.username).textInputAutocapitalization(.never).autocorrectionDisabled()
                .deskField().focused($focused,equals:.name).submitLabel(.next)
                .onSubmit { focused=place == .reset ? .code : .current }
                .accessibilityIdentifier("desk-name")
        }
    }
    private var currentField: some View {
        let label = place == .login ? t("Contraseña","Password") : t("Contraseña actual","Current password")
        return VStack(alignment:.leading,spacing:6) {
            Text(label).font(.subheadline.bold())
            SecureField(t("Contraseña","Password"),text:$current)
                .textContentType(.password).deskField().focused($focused,equals:.current)
                .privacySensitive().accessibilityLabel(Text(label))
                .accessibilityIdentifier(place == .assistance ? "desk-assistance-current" : "desk-password")
        }
    }
    private var rememberToggle: some View {
        Toggle(t("Recordarme 30 días en este iPhone","Remember me on this iPhone for 30 days"),isOn:$remember)
            .font(.subheadline).frame(minHeight:44)
    }
    @ViewBuilder private var newFields: some View {
        Text(t("Elige al menos 12 caracteres. Prueba con cuatro palabras.",
               "Use at least 12 characters. Try four words together.")).font(.callout)
        SecureField(t("Nueva contraseña","New password"),text:$password)
            .textContentType(.newPassword).deskField().focused($focused,equals:.password)
            .accessibilityIdentifier("desk-new-password")
        SecureField(t("Repite la contraseña","Repeat password"),text:$repeated)
            .textContentType(.newPassword).deskField().focused($focused,equals:.repeatPassword)
            .accessibilityIdentifier("desk-repeat-password")
        rememberToggle
    }

    @ViewBuilder private var credentials: some View {
        Text(title).font(.display(28)).accessibilityAddTraits(.isHeader)
        if place == .activate {
            Text(t("Para el ensayo personal, tu usuario será organizer. Si ya activaste el panel en la web, entra con el mismo usuario y contraseña.",
                   "For your personal rehearsal, your username is organizer. Already activated online? Sign in with the same username and password."))
        }
        if place == .reset { usernameField }
        if place == .activate || place == .reset {
            let prompt = place == .activate ? t("Código de activación","Activation code") : t("Código de recuperación","Recovery code")
            Text(prompt).font(.subheadline.bold())
            TextField(t("40 caracteres","40 characters"),text:$code,axis:.vertical)
                .font(.body.monospaced()).textInputAutocapitalization(.never).autocorrectionDisabled()
                .deskField().focused($focused,equals:.code).accessibilityIdentifier("desk-code")
            if place == .reset {
                Text(t("Si aún tienes acceso, genera un código nuevo en Mi cuenta. Solo si activaste antes la recuperación en persona, puedes pedir ayuda a quien registró tu negocio.",
                       "If you still have access, get a new code in My account. The organizer who enrolled your business can help in person only if you enabled this option beforehand."))
                    .font(.callout)
            }
        } else { currentField }
        if place == .remove {
            Text(service.account?.role == "organizer" ?
                 t("Se eliminarán tu acceso de organizador, el borrador y las entregas pendientes. Los negocios conservarán sus cuentas.",
                   "This deletes organizer access, your draft and pending handoffs. Businesses keep their own accounts.") :
                 service.account?.practice == true ?
                 t("Se eliminarán tu cuenta de prueba, la ficha, las revisiones, las ventas y los gastos. Descarga una copia en la web antes de continuar.",
                   "This deletes your practice account, listing, reviews, sales and expenses. Download a copy on the web first.") :
                 t("Tu cuenta, ficha y registros de ventas y gastos se eliminarán. Exporta tus registros en la web antes de continuar. Se conserva un registro de autorización sin el contenido de tu ficha.",
                   "This deletes your account, listing, sales and expenses. Export your records on the web first. An authorization record remains without the listing content."))
            Button(role:.destructive) { confirming=true } label: {
                Label(t("Eliminar mi cuenta","Delete my account"),systemImage:"trash")
                    .font(.headline).foregroundStyle(Color.red).frame(maxWidth:.infinity,minHeight:52)
            }.disabled(current.isEmpty).accessibilityIdentifier("desk-delete")
        } else {
            if place == .backup {
                Text(t("Tu código anterior dejará de funcionar.","This replaces your previous recovery code."))
            } else {
                newFields
                if place != .activate {
                    Text(t("Se cerrarán las demás sesiones y se reemplazará tu código de recuperación.",
                           "Other devices will be signed out and your recovery code will change.")).font(.footnote)
                }
            }
            Button { authenticate() } label: {
                LargeAction(label:place == .activate ? t("Activar mi panel","Activate dashboard") : t("Continuar","Continue"),symbol:"key")
            }.accessibilityIdentifier("desk-submit")
        }
    }

    @ViewBuilder private var backupScreen: some View {
        Text(t("Guarda tu acceso","Save your sign-in details")).font(.display(28))
        Text(t("Este código sirve para recuperar tu cuenta. Se muestra una sola vez. Guárdalo en un lugar privado.",
               "You can recover your account with this code. It’s shown once. Store it privately."))
        VStack(alignment:.leading,spacing:10) {
            Text(t("Usuario","Username")).font(.caption.bold())
            Text(verbatim:username).font(.headline).textSelection(.enabled)
            Text(t("Código de recuperación","Recovery code")).font(.caption.bold())
            Text(verbatim:backup).font(.body.monospaced()).textSelection(.enabled)
                .accessibilityIdentifier("desk-recovery-code")
        }.padding(16).frame(maxWidth:.infinity,alignment:.leading).borderPaper(16).privacySensitive()
        Toggle(t("Guardé el usuario y el código en privado.","I saved my username and code privately."),isOn:$saved)
            .accessibilityIdentifier("desk-saved")
        Button { backup=""; reload() } label: {
            LargeAction(label:t("Ir a mi panel","Go to dashboard"),symbol:"arrow.right")
        }.disabled(!saved).opacity(saved ? 1:0.48).accessibilityIdentifier("desk-continue")
    }

    @ViewBuilder private var management: some View {
        Text(verbatim:service.account?.login ?? username).font(.display(27)).textSelection(.enabled)
        Text(t("Usa la misma cuenta en tu teléfono y computadora.",
               "Use this same account on your phone and computer."))
        Button { move(.security) } label: {
            LargeAction(label:t("Cambiar contraseña","Change password"),symbol:"key")
        }.accessibilityIdentifier("desk-change")
        Button { move(.backup) } label: {
            Label(t("Nuevo código de recuperación","New recovery code"),systemImage:"rectangle.and.pencil.and.ellipsis")
                .frame(minHeight:44)
        }.accessibilityIdentifier("desk-backup")
        if service.account?.role == "owner", permissionState != .ready {
            permissionCheck
        } else if let owner = assistanceOwner {
            Button { move(.assistance) } label: {
                HStack(spacing: 10) {
                    Image(systemName: "person.badge.key")
                    VStack(alignment: .leading, spacing: 3) {
                        Text(t("Recuperación en persona", "In-person recovery")).font(.headline)
                        Text(assistanceStatus(owner.allowAssist == true))
                            .font(.subheadline).foregroundStyle(Color.slate)
                    }.multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.subheadline.bold())
                }
                .padding(14).frame(minHeight: 48).borderPaper(16).contentShape(Rectangle())
            }.accessibilityIdentifier("desk-assistance")
        }
        Button {
            perform {
                _ = try await request(["action":"signoutOthers"])
                message=t("Las otras sesiones se cerraron.","Other devices signed out.")
            }
        } label: {
            Label(t("Cerrar otras sesiones","Sign out other devices"),systemImage:"laptopcomputer.and.iphone")
                .frame(minHeight:44)
        }.accessibilityIdentifier("desk-others")
        Button {
            perform {
                _ = try await request(["action":"logout"])
                username=""
                move(.login)
            }
        } label: {
            LargeAction(label:t("Cerrar sesión","Sign out"),symbol:"rectangle.portrait.and.arrow.right",tint:.mango)
        }.accessibilityIdentifier("desk-logout")
        Divider()
        Text(t("Privacidad","Privacy")).font(.display(21))
        Text(t("Tu cuenta, fichas, permisos y registros de caja se almacenan en Supabase. Los registros de caja solo se consultan con tu cuenta. No guardes datos de clientes.",
               "Supabase stores your account, listings, approvals and shift records. Only your signed-in business can read shift records. Never enter customer data."))
            .font(.callout)
        if service.account?.role == "owner" {
            Text(t("En la web puedes descargar tus datos desde Cuenta. Ocultar tu negocio conserva tu historial.",
                   "On the web, download your data under Account. Hiding your listing preserves your history.")).font(.callout)
        }
        Link(destination:market.config.manage(english:market.en)) {
            Label(t("Panel en la web","Web dashboard"),systemImage:"safari").frame(minHeight:44)
        }
        Button(role:.destructive) { move(.remove) } label: {
            Label(t("Eliminar mi cuenta","Delete my account"),systemImage:"trash")
                .frame(minHeight:48).foregroundStyle(Color.red)
        }.accessibilityIdentifier("desk-remove")
    }

    // Another signed-in device may have granted or revoked this permission.
    // Do not show a cached value or offer a change until it has been checked.
    @ViewBuilder private var permissionCheck: some View {
        if permissionState == .unavailable {
            VStack(alignment: .leading, spacing: 6) {
                Text(t("No pudimos comprobar el permiso de recuperación en persona.",
                       "Couldn’t check your in-person recovery permission."))
                    .font(.subheadline).foregroundStyle(Color.orangeInk)
                Button {
                    permissionState = .loading
                    permissionQuery = UUID()
                } label: {
                    Label(t("Volver a intentar", "Try again"), systemImage: "arrow.clockwise")
                        .frame(minHeight: 44)
                }.accessibilityIdentifier("desk-permission-retry")
            }
        } else {
            ProgressView(t("Comprobando permiso de recuperación…", "Checking recovery permission…"))
                .frame(minHeight: 48)
        }
    }

    @MainActor private func readPermission(_ id: UUID) async {
        guard let before = service.account, before.role == "owner" else { return }
        do {
            let data = try await request(["action":"me"])
            guard !Task.isCancelled, permissionQuery == id, before.login == service.account?.login else { return }
            guard data.role == "owner", data.login == before.login, data.practice == before.practice,
                  data.profile?.id == before.profile?.id, data.allowAssist != nil else {
                permissionState = .unavailable
                return
            }
            apply(data)
            permissionState = .ready
        } catch {
            if !Task.isCancelled, permissionQuery == id { permissionState = .unavailable }
        }
    }

    private func assistanceStatus(_ allowed: Bool) -> String {
        allowed ? t("Activada", "Enabled") : t("Desactivada", "Off")
    }

    private func assistance(_ owner: DeskSnapshot) -> some View {
        let enabled = owner.allowAssist == true
        return VStack(alignment: .leading, spacing: 16) {
            Text(title).font(.display(28)).accessibilityAddTraits(.isHeader)
            Label(assistanceStatus(enabled), systemImage: enabled ? "checkmark.circle.fill" : "lock.fill")
                .font(.headline).foregroundStyle(Color.lagoon)
                .accessibilityIdentifier("desk-assistance-status")
            Text(t("Activa esta opción solo si confías en quien registró tu negocio. Esa persona podría restablecer el acceso a tu cuenta y ver tus ventas y gastos privados.",
                   "Only enable this if you trust the organizer who enrolled your business. They could reset access to your account and see your private sales and expenses."))
                .font(.callout.bold()).fixedSize(horizontal: false, vertical: true)
                .padding(15).background(Color.sand, in: RoundedRectangle(cornerRadius: 16))
            Text(t("Desactivarla cancela de inmediato los QR de recuperación pendientes. También se desactiva automáticamente al completar una recuperación en persona.",
                   "Turning this off immediately cancels pending recovery QRs. It also turns off automatically after a completed in-person recovery."))
                .font(.callout).fixedSize(horizontal: false, vertical: true)
            currentField
            Button { setAssistance(to: !enabled) } label: {
                LargeAction(label: enabled ? t("Desactivar recuperación en persona", "Turn off in-person recovery") :
                                t("Activar recuperación en persona", "Enable in-person recovery"),
                            symbol: enabled ? "lock.fill" : "person.badge.key")
            }
            .buttonStyle(.plain).disabled(current.isEmpty).opacity(current.isEmpty ? 0.5 : 1)
            .accessibilityIdentifier("desk-assistance-confirm")
            Text(t("Tu contraseña es solo para ti. No la compartas con el organizador.",
                   "Keep your own password private. Never share it with the organizer."))
                .font(.footnote).foregroundStyle(Color.slate)
        }
    }

    private func setAssistance(to desired: Bool) {
        guard place == .assistance, permissionState == .ready, !working,
              let owner = assistanceOwner, !current.isEmpty,
              (owner.allowAssist == true) != desired, !desired || owner.hasSponsor == true else { return }
        let credential = current
        current = ""
        perform {
            let result = try await request(["action": "assistance", "allowAssist": desired, "current": credential])
            guard result.login == owner.login, result.role == "owner", result.practice == owner.practice,
                  result.allowAssist == desired else { throw DeskFailure(code: "unavailable", en: market.en) }
            apply(result)
            move(.account)
            message = desired ? t("Recuperación en persona activada.", "In-person recovery enabled.") :
                t("Recuperación en persona desactivada. Se cancelaron los QR pendientes.",
                  "In-person recovery turned off. Pending recovery QRs were canceled.")
        }
    }

    private func move(_ next: DeskPlace) {
        focused=nil;message="";current="";password="";repeated="";code="";saved=false
        if next != .recovery { backup="" }
        place=next
        permissionState = .loading
        permissionQuery = (next == .account || next == .assistance) && service.account?.role == "owner" ? UUID() : nil
    }
    private func request(_ body:[String:Any]) async throws -> DeskSnapshot {
        try await service.request(body,market:market)
    }
    private func apply(_ snapshot: DeskSnapshot) {
        guard ["owner","organizer"].contains(snapshot.role), !snapshot.login.isEmpty else { return }
        service.account=snapshot
        username=snapshot.login
    }
    private func perform(_ action:@escaping @MainActor () async throws -> Void) {
        guard !working else { return }
        focused=nil;message="";working=true
        Task { @MainActor in
            defer { working=false }
            do { try await action() }
            catch {
                if place == .start || place == .recovery { move(.login) }
                message=error.localizedDescription
            }
        }
    }
    private func reload() {
        perform { try await loadBoard() }
    }
    private func loadBoard() async throws {
        let data=try await request(["action":"me"])
        guard ["owner","organizer"].contains(data.role), !data.login.isEmpty else {
            throw DeskFailure(code:"unavailable",en:market.en)
        }
        apply(data)
        move(.board)
    }
    private func authenticate() {
        perform {
            var data: [String:Any] = ["remember":remember]
            switch place {
            case .activate,.reset:
                let compact=code.filter { !$0.isWhitespace && $0 != "-" }.lowercased()
                guard compact.range(of:#"^[a-f0-9]{40}$"#,options:.regularExpression) != nil else {
                    throw DeskFailure(code:"code",en:market.en)
                }
                data["action"] = place == .activate ? "activate" : "reset"
                data[place == .activate ? "token":"recovery"] = compact
                if place == .reset { data["login"]=username.trimmedDesk }
            case .login:
                data["action"]="login";data["login"]=username.trimmedDesk;data["password"]=current
            case .security,.backup:
                data["action"] = place == .security ? "change":"backup"
                data["current"]=current
            default: return
            }
            if [.security,.reset,.activate].contains(place) {
                guard password == repeated else { throw DeskFailure(code:"mismatch",en:market.en) }
                guard password.trimmedDesk.count >= 12, password.utf8.count <= 72 else {
                    throw DeskFailure(code:"password",en:market.en)
                }
                data["password"]=password
            }
            let result=try await request(data)
            current="";password="";repeated="";code=""
            username=result.login
            if let recovery = result.recovery {
                backup = stride(from:0, to:recovery.count, by:5).map {
                    String(recovery.dropFirst($0).prefix(5))
                }.joined(separator:"-")
                move(.recovery)
            } else {
                move(.start)
                try await loadBoard()
            }
        }
    }
    private func remove() {
        perform {
            _ = try await request(["action":"delete","current":current,"confirm":true])
            username=""
            move(.login)
            message=t("Cuenta eliminada.","Account deleted.")
        }
    }
}

private extension String {
    var trimmedDesk: String { trimmingCharacters(in:.whitespacesAndNewlines) }
}
private extension View {
    func deskField() -> some View {
        self.padding(.horizontal,14).padding(.vertical,12)
            .frame(maxWidth:.infinity,minHeight:50,alignment:.leading)
            .background(Color.white,in: RoundedRectangle(cornerRadius:14))
            .overlay(RoundedRectangle(cornerRadius:14).stroke(Color.slate.opacity(0.52)))
    }
}
