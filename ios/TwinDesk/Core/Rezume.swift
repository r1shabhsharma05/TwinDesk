// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// ReZume (shared/rezume.js, Rezume.kt): go on here with the web page or document that's in front on
// the computer. It offers it (rz.offer), shown as one quiet notification, the last one only; tapped,
// the page opens in the browser, a document comes across (file.offer drop 'rezume'), stays in Received
// and opens. Sent on purpose (the computer's Send to): at once while TwinDesk is open, else a
// notification with a sound. iOS tells no app what's in front, so nothing is offered from here.
// Off until turned on, here or on the computer (the switch follows: pair.sync, key "rezume").
import Foundation
import UIKit

final class Rezume: Feature {
    struct Offer { let id: String; let kind: String; let title: String; let url: String; let name: String }

    private(set) var peer: JSON? // the computer's rz.policy
    private(set) var incoming: Offer?
    private(set) var message = ""
    private var dismissed: Set<String> = []
    private var wanted: Offer?   // tapped while the computer is away: taken once it's back
    private var link: URL?       // opened once TwinDesk is in front (a notification's tap)

    func opt(_ k: String, _ def: Bool = true) -> Bool { core.store.flag("rezume." + k, def) }
    var on: Bool { opt("on", false) }
    var peerOn: Bool { peer?.bool("on") == true }

    override init(_ core: Core) {
        super.init(core)
        NotificationCenter.default.addObserver(self, selector: #selector(front), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    // sync: tell the computer, unless it's the computer's change being taken here.
    func set(_ k: String, _ v: Bool, sync: Bool = true) {
        guard opt(k, k != "on") != v else { return }
        core.store.setFlag("rezume." + k, v)
        apply()
        if sync && k == "on" { core.send(msg(Proto.T.pairSync, ["key": "rezume", "value": v])) }
        if sync && k == "receive" { core.sync.rezumeReceive(v) }
    }

    func apply() {
        sendPolicy()
        if !on || !opt("receive") { forget() }
        core.changed()
    }

    private func sendPolicy() {
        guard core.connected else { return }
        core.send(msg(Proto.T.rzPolicy, ["on": on && opt("receive"), "web": opt("web"), "docs": opt("docs"), "apps": false, "push": opt("push"), "detect": false]))
    }

    private func forget() {
        incoming = nil
        Notifier.shared.cancel("rezume")
    }

    override func onWelcome(_ host: Computer, _ m: JSON) {
        incoming = nil
        sendPolicy()
        if let w = wanted { wanted = nil; take(w) }
    }

    override func onClosed() {
        peer = nil
        message = ""
        forget()
    }

    override func onMessage(_ t: String, _ m: JSON) -> Bool {
        switch t {
        case Proto.T.rzPolicy:
            let first = peer == nil
            peer = m
            if first { sendPolicy() } // ours may have come before ReZume loaded there (when it's turned on)
            core.changed()
        case Proto.T.rzOffer: offer(m)
        case Proto.T.rzClear:
            if incoming?.id == m.str("id", max: 64) { forget(); core.changed() }
        case Proto.T.rzTake:
            core.send(msg(Proto.T.rzDone, ["id": m.str("id", max: 64), "ok": false, "why": "The phone has no document to send"]))
        case Proto.T.rzDone:
            if !m.bool("ok") {
                let why = m.str("why", max: 200)
                message = why.isEmpty ? tr("It couldn’t be sent") : why
                core.changed()
            }
        default: return false
        }
        return true
    }

    private func offer(_ m: JSON) {
        let id = m.str("id", max: 64)
        guard on, opt("receive"), !id.isEmpty, !dismissed.contains(id) else { return }
        let title = m.str("title", max: 300)
        let o: Offer
        switch m.str("kind", max: 16) {
        case "web":
            guard opt("web"), let u = Self.web(m.str("url", max: 8192)) else { return }
            o = Offer(id: id, kind: "web", title: title.isEmpty ? u.absoluteString : title, url: u.absoluteString, name: "")
        case "doc":
            guard opt("docs") else { return }
            let last = m.str("name", max: 1000).split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map { String($0.prefix(200)) } ?? "Document"
            o = Offer(id: id, kind: "doc", title: title.isEmpty ? last : title, url: "", name: last)
        default: return
        }
        let push = m.bool("push") && opt("push")
        if push && UIApplication.shared.applicationState == .active { return take(o) }
        incoming = o
        if opt("notify") || push {
            Notifier.shared.rezume(o.title, from: core.host?.name ?? tr("the computer"), info: ["id": o.id, "kind": o.kind, "url": o.url, "name": o.name], loud: push)
        }
        core.changed()
    }

    func dismiss() {
        if let o = incoming { dismissed.insert(o.id) }
        forget()
        core.changed()
    }

    // The notification's tap: what it says, whether or not the computer's offer is still known here.
    func tapped(_ info: [AnyHashable: Any]) {
        let s = { (k: String) in info[k] as? String ?? "" }
        take(Offer(id: s("id"), kind: s("kind"), title: "", url: s("url"), name: s("name")))
    }

    func take(_ o: Offer) {
        if incoming?.id == o.id { incoming = nil }
        Notifier.shared.cancel("rezume")
        message = ""
        if o.kind == "web" {
            link = Self.web(o.url)
            if UIApplication.shared.applicationState == .active { front() }
        } else if o.kind == "doc", !o.id.isEmpty {
            AppUI.shared.open(.rezume)
            if core.connected { fetch(o) } else { wanted = o }
        }
        core.changed()
    }

    @objc private func front() {
        guard let u = link else { return }
        link = nil
        UIApplication.shared.open(u) { ok in
            if !ok { self.message = tr("No app here opens {url}", ["url": u.absoluteString]); self.core.changed() }
        }
    }

    // It comes into a folder of its own, so it's known which file it is, then goes to Received.
    private func fetch(_ o: Offer) {
        message = tr("Getting {name}…", ["name": o.name])
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("ReZume-" + UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        core.files.expect("rz-" + o.id, into: dir) { ok in DispatchQueue.main.async { self.arrived(ok, dir, o.name) } }
        core.send(msg(Proto.T.rzTake, ["id": o.id]))
    }

    private func arrived(_ ok: Bool, _ dir: URL, _ name: String) {
        let fm = FileManager.default
        defer { try? fm.removeItem(at: dir) }
        message = tr("{name} didn’t arrive", ["name": name])
        if ok, let f = (try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil))?.first {
            let base = f.deletingPathExtension().lastPathComponent, ext = f.pathExtension
            var to = Files.receivedDir.appendingPathComponent(f.lastPathComponent), i = 2
            while fm.fileExists(atPath: to.path) { // both are kept, as with every file received
                to = Files.receivedDir.appendingPathComponent(ext.isEmpty ? "\(base) \(i)" : "\(base) \(i).\(ext)")
                i += 1
            }
            if (try? fm.moveItem(at: f, to: to)) != nil {
                message = ""
                AppUI.shared.preview = to
            }
        }
        core.changed()
    }

    // http and https only.
    static func web(_ s: String) -> URL? {
        guard let u = URL(string: s), let scheme = u.scheme?.lowercased(), scheme == "http" || scheme == "https", u.host?.isEmpty == false else { return nil }
        return u
    }
}
