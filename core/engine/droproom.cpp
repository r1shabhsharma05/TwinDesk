// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
#include "droproom.h"
#include "jstext.h"
#include "places.h"
#include <filesystem>

namespace td {
namespace {

using S = std::string;
constexpr double kMaxFile = 5 * 1024 * 1024;
constexpr size_t kMaxText = 8000, kHiIds = 300, kMaxAnswer = 150, kBatch = 6 * 1024 * 1024, kView = 300;
constexpr int kHello = 4000;
const Json kNone{std::initializer_list<std::pair<S, Json>>{}};

bool shape(const Json &v, size_t least, size_t most, const char *more) {
  const S &s = v.s();
  return v.kind() == Json::String && s.size() >= least && s.size() <= most && std::all_of(s.begin(), s.end(), [&](char c) { return (c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c && strchr(more, c)); });
}
bool device(const Json &v) { return shape(v, 1, 64, "_.:-"); }
bool itemId(const Json &v) { return shape(v, 8, 64, "_-"); }
S str(const Json &v, size_t n) { return v.kind() == Json::String ? js::cut(v.s(), n) : ""; }
S either(const S &a, const S &b) { return a.empty() ? b : a; }

bool sixtyFour(const S &s) { // ^[A-Za-z0-9+/]*={0,2}$
  const size_t e = s.find('=');
  const size_t n = e == s.npos ? s.size() : e;
  if (s.size() - n > 2 || s.find_first_not_of('=', n) != s.npos) return false;
  return std::all_of(s.begin(), s.begin() + ptrdiff_t(n), [](char c) { return (c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '+' || c == '/'; });
}

// Without the characters that make a name read otherwise than it is, and what no disk takes.
S safeName(const Json &v) {
  const S n = str(v, 10000);
  S o;
  for (size_t k = 0; k < n.size();) {
    const size_t at = k;
    const uint32_t u = js::letter(n, k);
    if ((u >= 0x200b && u <= 0x200f) || (u >= 0x202a && u <= 0x202e) || (u >= 0x2060 && u <= 0x2069) || u == 0xfeff || u == 0x61c) continue;
    if (u < 32 || u == 127 || (u < 128 && strchr("\\/:*?\"<>|", int(u)))) o += '_';
    else o.append(n, at, k - at);
  }
  if (const size_t dots = std::min(o.find_first_not_of('.'), o.size())) o.replace(0, dots, "_");
  o = js::trim(o);
  const S stem = js::lower(o.substr(0, o.find('.')));
  const bool port = stem.size() == 4 && (stem.rfind("com", 0) == 0 || stem.rfind("lpt", 0) == 0) && stem[3] >= '0' && stem[3] <= '9';
  if (port || stem == "con" || stem == "prn" || stem == "aux" || stem == "nul") o = "_" + o;
  return either(places::capName(o), "file");
}

// By its ending: a file merely named "png" has none, so it isn't a picture.
S mimeOf(const S &path) {
  static const std::map<S, const char *> all{{".png", "image/png"}, {".jpg", "image/jpeg"}, {".jpeg", "image/jpeg"}, {".gif", "image/gif"}, {".webp", "image/webp"}, {".bmp", "image/bmp"}, {".heic", "image/heic"},
    {".pdf", "application/pdf"}, {".txt", "text/plain"}, {".mp4", "video/mp4"}, {".mov", "video/quicktime"}, {".mp3", "audio/mpeg"}, {".zip", "application/zip"}};
  const auto x = all.find(js::lower(places::ext(places::base(path))));
  return x == all.end() ? "application/octet-stream" : x->second;
}
bool picture(const S &mime) {
  static const std::set<S> all{"image/png", "image/jpg", "image/jpeg", "image/gif", "image/webp", "image/bmp"};
  return all.count(mime);
}
// What runs when it's opened, on any of the three systems: from another device it's shown in its folder instead.
bool runs(const S &path) {
  static const std::set<S> all{"exe", "com", "scr", "pif", "bat", "cmd", "ps1", "psm1", "psd1", "vbs", "vbe", "js", "jse", "mjs", "wsf", "wsh", "hta", "msi", "msp", "msix", "appx", "appinstaller", "lnk", "url", "reg", "cpl", "jar",
    "application", "appref-ms", "scf", "inf", "msc", "chm", "dll", "gadget", "settingcontent-ms", "library-ms", "search-ms", "iso", "img", "vhd", "vhdx", "app", "command", "tool", "terminal", "workflow", "scpt", "applescript",
    "pkg", "mpkg", "dmg", "sh", "bash", "zsh", "csh", "ksh", "fish", "desktop", "run", "appimage", "py", "pyw", "pl", "rb", "php", "deb", "rpm", "flatpakref", "snap"};
  const size_t dot = path.rfind('.');
  return dot != path.npos && all.count(js::lower(path.substr(dot + 1)));
}

} // namespace

DropRoom::DropRoom(Clock &clock, Hooks h) : clock_(clock), h_(std::move(h)), root_(places::join(h_.dir, "drop")) {}
DropRoom::~DropRoom() { flush(); }

// ---- kept ----

void DropRoom::load() {
  if (std::exchange(loaded_, true)) return;
  Json j;
  if (!Json::parse(places::read(places::join(root_, "room.json")), j)) return;
  k_ = j["k"].num(), read_ = j["read"].num();
  std::set<S> had;
  for (const Json &x : j["items"].list()) {
    if (!itemId(x["id"]) || !had.insert(x["id"].s()).second) continue;
    Item o;
    o.id = x["id"].s(), o.from = x["from"].s(), o.name = x["name"].s(), o.os = x["os"].s(), o.to = x["to"].s(), o.text = x["text"].s();
    o.at = x["at"].num(), o.k = x["k"].num(), o.hid = x["hid"].yes(), o.gone = x["gone"].yes();
    const Json &f = x["file"];
    if ((o.hasFile = f.kind() == Json::Object)) o.file = f["name"].s(), o.size = f["size"].num(), o.mime = f["mime"].s(), o.path = places::base(f["path"].s());
    items_.push_back(std::move(o));
  }
  std::stable_sort(items_.begin(), items_.end(), [](const Item &a, const Item &b) { return a.at != b.at ? a.at < b.at : a.id < b.id; });
}
void DropRoom::save() {
  rev_++;
  if (!saveTimer_) saveTimer_ = clock_.after(300, [this] { saveTimer_ = 0, flush(); });
}
void DropRoom::flush() {
  if (!loaded_ || !rev_) return;
  clock_.cancel(saveTimer_), saveTimer_ = 0;
  Json l = Json::List{};
  for (const Item &x : items_) {
    Json o = plain(x);
    if (x.hasFile) o.set("file", Json{{"name", x.file}, {"size", x.size}, {"mime", x.mime}, {"path", x.path}});
    o.set("k", x.k);
    if (x.hid) o.set("hid", true);
    if (x.gone) o.set("gone", true);
    l.push(std::move(o));
  }
  S why = places::folder(root_);
  if (why.empty()) why = places::write(places::join(root_, "room.json"), Json{{"v", 1}, {"k", k_}, {"read", read_}, {"items", l}}.text());
  if (!why.empty()) h_.log("[drop] save: " + why);
}
DropRoom::Item *DropRoom::find(const S &id) {
  for (Item &x : items_) if (x.id == id) return &x;
  return nullptr;
}
S DropRoom::place(const Item &x) const { return x.hasFile && !x.path.empty() ? places::join(places::join(places::join(root_, "files"), x.id), x.path) : ""; }
bool DropRoom::write(Item &x, const S &data) {
  const S dir = places::join(places::join(root_, "files"), x.id);
  S why = places::folder(dir);
  if (why.empty()) why = places::write(places::join(dir, x.file), data);
  if (!why.empty()) return h_.log("[drop] file: " + why), false;
  return x.path = x.file, true;
}
void DropRoom::wipe(Item &x) {
  if (!place(x).empty()) {
    std::error_code e;
    std::filesystem::remove_all(std::filesystem::u8path(places::join(places::join(root_, "files"), x.id)), e);
  }
  x.text.clear(), x.hasFile = false, x.file.clear(), x.mime.clear(), x.path.clear(), x.size = 0;
}
// The oldest go past so many items or so many bytes of files.
void DropRoom::trim() {
  double bytes = 0;
  for (const Item &x : items_) if (!x.path.empty()) bytes += x.size;
  while (items_.size() > h_.keep || (bytes > h_.keepBytes && !items_.empty())) {
    if (!items_[0].path.empty()) bytes -= items_[0].size;
    wipe(items_[0]), items_.erase(items_.begin());
  }
}
void DropRoom::insert(Item x) {
  const auto at = std::upper_bound(items_.begin(), items_.end(), x, [](const Item &a, const Item &b) { return a.at != b.at ? a.at < b.at : a.id < b.id; });
  items_.insert(at, std::move(x));
  trim();
}

// ---- who sees what, and how it goes ----

bool DropRoom::shown(const Item &x, const Json &blocked) const { return !x.hid && !x.gone && mine(x) && (x.from == h_.self || !js::truthy(blocked[x.from])); }
Json DropRoom::plain(const Item &x) {
  Json o{{"id", x.id}, {"from", x.from}, {"name", x.name}, {"os", x.os}, {"at", x.at}, {"to", x.to}};
  if (!x.text.empty()) o.set("text", x.text);
  return o;
}
Json DropRoom::wire(const Item &x, const S &data) {
  Json o = plain(x);
  if (x.gone) o.set("gone", true);
  else if (x.hasFile) o.set("file", Json{{"name", x.file}, {"size", x.size}, {"mime", x.mime}, {"data", js::base64(data)}});
  return o;
}
Json DropRoom::tomb(const Item &x) { return Json{{"t", "drop.del"}, {"id", x.id}, {"from", x.from}, {"at", x.at}, {"to", x.to}}; }
void DropRoom::flood(const Json &m, const S &except, const Item &x) {
  for (const S &id : h_.links()) if (id != except && id != h_.self && sees(id, x)) h_.send(id, m);
}

// ---- the links ----

void DropRoom::up(const S &id) {
  if (id.empty()) return;
  const int64_t now = clock_.now();
  upAt_[id] = now;
  if (const auto h = heardAt_.find(id); h != heardAt_.end() && now - h->second > 3000) heardAt_.erase(h); // its hello may come first
  if (!on()) return;
  load();
  std::vector<const Item *> l;
  for (const Item &x : items_) if (sees(id, x)) l.push_back(&x);
  if (l.size() > kHiIds) l.erase(l.begin(), l.end() - ptrdiff_t(kHiIds));
  Json ids = Json::List{}, gone = Json::List{};
  for (const Item *x : l) {
    ids.push(x->id);
    if (x->gone) gone.push(x->id);
  }
  Json hi{{"t", "drop.hi"}, {"ids", ids}, {"gone", gone}};
  if (l.size() == kHiIds) hi.set("since", l[0]->at);
  h_.send(id, hi);
  if (h_.phone(id)) who(id);
}

// A phone's To picker: this computer and every device it knows, the phone itself left out.
void DropRoom::who(const S &id) {
  Json l = Json::List{Json{{"id", h_.self}, {"name", js::cut(h_.name(), 64)}, {"os", h_.os}, {"online", true}}};
  const Json all = members();
  for (const Json &d : all.list()) if (!d["id"].is(id) && l.list().size() < 33) l.push(d);
  h_.send(id, Json{{"t", "drop.who"}, {"members", l}});
}

// The devices a message reaches now that have Drop off, by name: one with it on says hello as it connects or turns it on.
Json DropRoom::offFor(const Json &to) const {
  const auto links = h_.links();
  const int64_t now = clock_.now();
  Json l = Json::List{};
  const Json all = members();
  for (const Json &d : all.list()) {
    const S &id = d["id"].s();
    const auto at = upAt_.find(id);
    if ((to.is("*") || !js::truthy(to) || to.is(id)) && std::count(links.begin(), links.end(), id) && !heardAt_.count(id) && at != upAt_.end() && now - at->second > kHello) l.push(d["name"]);
  }
  return l;
}

void DropRoom::heard(const Json &m, const S &from) {
  if (from.empty()) return;
  heardAt_[from] = clock_.now();
  if (!on()) return;
  load();
  const Json &t = m["t"];
  bool any = false;
  if (t.is("drop.hi")) return answer(m, from);
  if (t.is("drop.who")) return h_.phone(from) ? who(from) : void();
  if (t.is("drop.msgs")) for (size_t n = 0; n < std::min(m["items"].list().size(), kMaxAnswer); n++) any = take(m["items"].at(n), false, from) || any;
  else if (t.is("drop.msg")) any = take(m["item"], false, from);
  else if (t.is("drop.del")) any = take(m, true, from);
  if (any) h_.change();
}

// What it hasn't got, and deletions it hasn't heard of.
void DropRoom::answer(const Json &m, const S &from) {
  std::set<S> have, buried;
  for (const Json &x : m["ids"].list()) if (x.kind() == Json::String && have.size() < kHiIds * 2) have.insert(x.s());
  for (const Json &x : m["gone"].list()) if (x.kind() == Json::String && buried.size() < kHiIds) buried.insert(x.s());
  const double since = js::number(m["since"]);
  std::vector<S> lack;
  for (const Item &x : items_) if (!x.hid && (!have.count(x.id) || (x.gone && !buried.count(x.id))) && x.at >= since && sees(from, x)) lack.push_back(x.id);
  if (lack.size() > kMaxAnswer) lack.erase(lack.begin(), lack.end() - ptrdiff_t(kMaxAnswer));
  hand(from, std::move(lack));
}
// A few MB at a time, with room for everything else in between.
void DropRoom::hand(const S &to, std::vector<S> ids) {
  Json l = Json::List{};
  size_t size = 0, n = 0;
  for (; n < ids.size(); n++) {
    const Item *x = find(ids[n]);
    if (!x || x->hid) continue;
    const size_t most = x->hasFile ? size_t(x->size) / 3 * 4 + 4 : 200 + x->text.size();
    if (!l.list().empty() && size + most > kBatch) break;
    const S data = x->hasFile ? places::read(place(*x)) : "";
    if (x->hasFile && double(data.size()) != x->size) continue; // it's gone from the disk
    l.push(wire(*x, data)), size += most;
  }
  if (l.list().empty() || !h_.send(to, Json{{"t", "drop.msgs"}, {"items", l}}) || n >= ids.size()) return;
  ids.erase(ids.begin(), ids.begin() + ptrdiff_t(n));
  clock_.after(200, [this, to, ids = std::move(ids), a = std::weak_ptr<bool>(alive_)] { if (!a.expired() && on()) hand(to, ids); });
}

// One that came in, checked.
bool DropRoom::clean(const Json &m, bool gone, Item &o, S &data) {
  if (!itemId(m["id"]) || !device(m["from"])) return false;
  const double at = js::number(m["at"]);
  const Json &to = m["to"];
  if (!std::isfinite(at) || at <= 0 || (m.has("to") && !to.is("*") && !device(to))) return false;
  o.id = m["id"].s(), o.from = m["from"].s(), o.name = str(m["name"], 64), o.os = str(m["os"], 10), o.at = std::round(at), o.to = m.has("to") ? to.s() : "*";
  if ((o.gone = gone || m["gone"].yes())) return true;
  o.text = str(m["text"], kMaxText);
  const Json &f = m["file"];
  if (f.kind() == Json::Object) {
    const double size = js::number(f["size"]);
    const S &b = f["data"].s();
    if (std::floor(size) != size || size < 0 || size > kMaxFile || double(b.size()) > std::ceil(kMaxFile / 3) * 4 + 4 || !sixtyFour(b)) return false;
    data = js::unbase64(b);
    if (double(data.size()) != size) return false;
    o.hasFile = true, o.file = safeName(f["name"]), o.size = size, o.mime = str(f["mime"], 100);
  }
  return o.hasFile || !o.text.empty();
}

// Kept and passed on the first time. true: the room changed.
bool DropRoom::take(const Json &raw, bool gone, const S &from) {
  Item it;
  S data;
  if (!clean(raw, gone, it, data)) return false;
  if (h_.phone(from) && it.from != from) return false; // a phone only speaks for itself
  // A device on a link of our own sends us its items itself: another one claiming to be it is lying.
  const auto links = h_.links();
  if (it.from != from && it.from != h_.self && std::count(links.begin(), links.end(), it.from)) return false;
  Item *const old = find(it.id);
  if (it.from == h_.self && !old && !it.gone) return false; // ours, cleared here: not back
  if (old) {
    if (!it.gone || old->gone || old->from != it.from) return false;
    wipe(*old), old->gone = true;
    flood(tomb(it), from, it);
    return save(), true;
  }
  if (it.hasFile && !write(it, data)) return false;
  it.k = ++k_;
  const Json m = it.gone ? tomb(it) : Json{{"t", "drop.msg"}, {"item", wire(it, data)}};
  insert(it), save();
  flood(m, from, it);
  if (it.from != h_.self && shown(it, h_.settings()["blocked"])) h_.note(either(publicOf(it, members())["name"].s(), "Drop"), js::cut(either(it.text, it.file), 200));
  return true;
}

// ---- this device ----

Json DropRoom::members() const {
  Json l = Json::List{};
  const Json all = h_.members();
  for (const Json &d : all.list()) {
    const S &id = d["id"].s();
    if (!id.empty() && id != h_.self) l.push(Json{{"id", id}, {"name", either(str(d["name"], 64), id.substr(0, 8))}, {"os", str(d["os"], 10)}, {"online", js::truthy(d["online"])}});
  }
  return l;
}
// The name shown is the one this device knows it by, not what its sender wrote.
Json DropRoom::publicOf(const Item &x, const Json &members) const {
  Json o = plain(x);
  for (const Json &d : members.list()) if (d["id"].is(x.from)) o.set("name", d["name"]);
  const Json text = o["text"];
  o.erase("text"), o.set("mine", x.from == h_.self);
  if (text) o.set("text", text);
  if (x.hasFile) o.set("file", Json{{"name", x.file}, {"size", x.size}, {"mime", x.mime}, {"image", picture(x.mime)}});
  return o;
}

Json DropRoom::post(const Json &to, const S &text, const S *path) {
  const auto no = [](const char *why) { return Json{{"ok", false}, {"why", why}}; };
  if (!on()) return no("off");
  load();
  Item it;
  it.id = h_.id(), it.from = h_.self, it.name = js::cut(h_.name(), 64), it.os = h_.os, it.at = double(clock_.now()), it.to = device(to) ? to.s() : "*";
  it.text = js::cut(js::trim(text), kMaxText);
  S data;
  if (path) {
    std::error_code e;
    const auto at = std::filesystem::u8path(*path);
    if (!std::filesystem::is_regular_file(at, e)) return no("read");
    const auto size = std::filesystem::file_size(at, e);
    if (e) return no("read");
    if (double(size) > kMaxFile) return no("big");
    data = places::read(*path);
    if (data.size() != size) return no("read");
    it.hasFile = true, it.file = safeName(places::base(*path)), it.size = double(data.size()), it.mime = mimeOf(*path);
    if (!write(it, data)) return no("read");
  }
  if (it.text.empty() && !it.hasFile) return no("empty");
  it.k = read_ = ++k_;
  insert(it), save();
  flood(Json{{"t", "drop.msg"}, {"item", wire(it, data)}}, "", it);
  h_.change();
  return Json{{"ok", true}, {"id", it.id}};
}

// For me (hidden here, never sent again) or for everyone (only the sender's own).
bool DropRoom::del(const S &id, bool everyone) {
  load();
  Item *const x = find(id);
  if (!x || x->gone || (everyone && x->from != h_.self)) return false;
  wipe(*x);
  (everyone ? x->gone : x->hid) = true;
  if (everyone) flood(tomb(*x), "", *x);
  save(), h_.change();
  return true;
}
void DropRoom::block(const S &id, bool on, const Json &name) {
  if (!device(id) || id == h_.self) return;
  Json s = h_.settings(), b = s["blocked"].kind() == Json::Object ? s["blocked"] : kNone;
  if (on) b.set(id, either(str(name, 64), id.substr(0, 8)));
  else b.erase(id);
  s.set("blocked", b), h_.set(s);
  h_.change();
}
int DropRoom::unread() {
  const Json blocked = h_.settings()["blocked"];
  return int(std::count_if(items_.begin(), items_.end(), [&](const Item &x) { return x.k > read_ && x.from != h_.self && shown(x, blocked); }));
}

Json DropRoom::view() {
  const Json s = h_.settings(), all = members();
  const bool on = s["on"].yes();
  if (on) load();
  Json::List l;
  for (auto x = items_.rbegin(); on && x != items_.rend() && l.size() < kView; ++x) {
    if (!shown(*x, s["blocked"])) continue;
    Json o = publicOf(*x, all);
    if (x->to != "*") {
      S name = x->to == h_.self ? js::cut(h_.name(), 64) : "";
      for (const Json &d : all.list()) if (d["id"].is(x->to)) name = d["name"].s();
      o.set("toName", name);
    }
    l.push_back(std::move(o));
  }
  std::reverse(l.begin(), l.end());
  Json blocked = Json::List{};
  for (const auto &[id, name] : s["blocked"].map()) blocked.push(Json{{"id", id}, {"name", name}});
  return Json{{"on", on}, {"me", h_.self}, {"members", all}, {"items", l}, {"unread", unread()}, {"blocked", blocked}, {"maxFile", kMaxFile}};
}
Json DropRoom::state() {
  const bool is = on();
  return Json{{"on", is}, {"unread", is ? unread() : 0}, {"rev", rev_}};
}

Json DropRoom::files(const Json &to, const Json &paths) {
  Json big = Json::List{}, bad = Json::List{};
  int sent = 0, n = 0;
  for (const Json &p : paths.list()) {
    if (p.kind() != Json::String || ++n > 20) continue;
    const Json r = post(to, "", &p.s());
    if (r["ok"].yes()) sent++;
    else if (r["why"].is("off")) return r;
    else (r["why"].is("big") ? big : bad).push(places::base(p.s()));
  }
  Json o{{"ok", big.list().empty() && bad.list().empty()}, {"sent", sent}, {"big", big}, {"bad", bad}};
  if (sent) o.set("off", offFor(to));
  return o;
}

void DropRoom::act(const Json &a, Answer done) {
  const S what = a["do"].s(), id = a["id"].s();
  const Json yes{{"ok", true}}, no{{"ok", false}};
  if (on()) load();
  Item *const x = id.empty() ? nullptr : find(id);
  const S at = x ? place(*x) : "";
  if (what == "view") return done(view());
  if (what == "send") {
    Json r = post(a["to"], a["text"].s(), nullptr);
    if (r["ok"].yes()) r.set("off", offFor(a["to"]));
    return done(r);
  }
  if (what == "files") {
    if (a["paths"].kind() == Json::Array) return done(files(a["to"], a["paths"]));
    return h_.pick([this, to = a["to"], done, alive = std::weak_ptr<bool>(alive_)](const Json &l) { if (!alive.expired()) done(files(to, l)); });
  }
  if (what == "del") return done(Json{{"ok", del(id, a["all"].yes())}});
  if (what == "clear") {
    load();
    for (Item &i : items_) if (mine(i) && !i.hid && !i.gone) wipe(i), i.hid = true;
    return save(), h_.change(), done(yes);
  }
  if (what == "read") {
    load();
    if (read_ != k_) read_ = k_, save(), h_.change();
    return done(yes);
  }
  if (what == "open" || what == "reveal") {
    if (at.empty()) return done(no);
    const bool show = what == "reveal" || runs(at);
    show ? h_.reveal(at) : h_.open(at);
    return done(Json{{"ok", true}, {"shown", show && what == "open"}});
  }
  if (what == "save") {
    if (at.empty()) return done(no);
    const S dir = h_.downloads(), file = places::base(at), ext = places::ext(file), stem = file.substr(0, file.size() - ext.size());
    S why = places::folder(dir), to = places::join(dir, file);
    for (int n = 2; n < 1000 && places::taken(to); n++) to = places::join(dir, stem + " (" + std::to_string(n) + ")" + ext);
    std::error_code e;
    if (why.empty() && !std::filesystem::copy_file(std::filesystem::u8path(at), std::filesystem::u8path(to), e)) why = e ? e.message() : "It’s there already";
    if (!why.empty()) return done(Json{{"ok", false}, {"why", why}});
    h_.reveal(to);
    return done(Json{{"ok", true}, {"path", to}});
  }
  if (what == "thumb") {
    const S data = !at.empty() && x->mime.rfind("image/", 0) == 0 ? places::read(at) : "";
    return done(data.empty() ? Json("") : Json("data:" + x->mime + ";base64," + js::base64(data)));
  }
  if (what != "set") return done({});
  if (a["on"].kind() == Json::Bool) {
    Json s = h_.settings();
    s.set("on", a["on"]), h_.set(s);
    if (a["on"].yes()) for (const S &n : h_.links()) up(n);
    h_.change();
  }
  if (a["block"]["id"].kind() == Json::String) block(a["block"]["id"].s(), !a["block"]["on"].is(false), a["block"]["name"]);
  done(yes);
}

} // namespace td
