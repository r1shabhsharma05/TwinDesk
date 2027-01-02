// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// Drop: one conversation for every TwinDesk device (shared/drop.js says what goes over the links), and what its page asks for.
// Computers keep every item and pass it on once; a phone is sent only what it may see. Kept in <data>/drop/room.json and
// <data>/drop/files/<id>/. test/droproom.js holds it against shared/drop.js.
#pragma once
#include "json.h"
#include "loop.h"
#include <map>
#include <set>

namespace td {

class DropRoom {
public:
  using S = std::string;
  using Answer = std::function<void(const Json &)>;
  struct Hooks {
    S self, os, dir; // this device; its data folder
    std::function<S()> name, id; // id: of a new item
    std::function<Json()> settings; // {on, blocked}
    std::function<void(const Json &)> set; // … as it is from now on
    std::function<std::vector<S>()> links; // who has a link of its own here
    std::function<bool(const S &id, const Json &)> send;
    std::function<bool(const S &id)> phone;
    std::function<Json()> members; // [{id, name, os, online}]
    std::function<void()> change;
    std::function<void(const S &title, const S &body)> note;
    std::function<void(Answer)> pick; // Attach…: [paths]
    std::function<void(const S &path)> open, reveal;
    std::function<S()> downloads;
    std::function<void(const S &)> log;
    size_t keep = 500;
    double keepBytes = 200. * 1024 * 1024;
  };
  DropRoom(Clock &clock, Hooks h);
  ~DropRoom();
  DropRoom(const DropRoom &) = delete;
  DropRoom &operator=(const DropRoom &) = delete;

  static bool ours(const S &t) { return t.rfind("drop.", 0) == 0; }
  void up(const S &id); // a link came up
  void heard(const Json &m, const S &from);
  void act(const Json &a, Answer done); // what the page asks
  Json state(); // with every push; the page asks for the view when rev is another
  Json view();
  void flush();

private:
  struct Item {
    S id, from, name, os, to, text;
    double at = 0, k = 0, size = 0;
    S file, mime, path; // file: its name; path: what it's called on the disk here
    bool hasFile = false, hid = false, gone = false;
  };
  using Items = std::vector<Item>;
  static bool clean(const Json &m, bool gone, Item &o, S &data);
  void load();
  void save();
  Item *find(const S &id);
  S place(const Item &x) const;
  bool write(Item &x, const S &data);
  void wipe(Item &x); // its text and its file
  void trim();
  void insert(Item x);
  bool on() const { return h_.settings()["on"].yes(); }
  bool mine(const Item &x) const { return x.to == "*" || x.to == h_.self || x.from == h_.self; }
  bool shown(const Item &x, const Json &blocked) const;
  bool sees(const S &peer, const Item &x) const { return !h_.phone(peer) || x.to == "*" || x.to == peer || x.from == peer; }
  static Json plain(const Item &x);
  static Json wire(const Item &x, const S &data);
  static Json tomb(const Item &x);
  void flood(const Json &m, const S &except, const Item &x);
  void who(const S &id);
  void answer(const Json &m, const S &from);
  void hand(const S &to, std::vector<S> ids);
  bool take(const Json &raw, bool gone, const S &from);
  Json members() const;
  Json publicOf(const Item &x, const Json &members) const;
  Json post(const Json &to, const S &text, const S *path);
  Json files(const Json &to, const Json &paths);
  Json offFor(const Json &to) const;
  bool del(const S &id, bool everyone);
  void block(const S &id, bool on, const Json &name);
  int unread();

  Clock &clock_;
  const Hooks h_;
  const S root_;
  Items items_; // by time
  bool loaded_ = false;
  double k_ = 0, read_ = 0;
  int rev_ = 0, saveTimer_ = 0;
  std::map<S, int64_t> upAt_, heardAt_;
  std::shared_ptr<bool> alive_ = std::make_shared<bool>(true);
};

} // namespace td
