// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
#include "weburl.h"
#include <cstdint>
#include <cstring>
#include <vector>

namespace td {

namespace {
int hex(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
char small(char c) { return c >= 'A' && c <= 'Z' ? char(c + 32) : c; }
void add(std::string &o, uint8_t c, const char *also) {
  const auto one = [&](uint8_t b) { o += '%', o += "0123456789ABCDEF"[b >> 4], o += "0123456789ABCDEF"[b & 15]; };
  if (c > 0x7f) one(uint8_t(0xc0 | c >> 6)), one(uint8_t(0x80 | (c & 63)));
  else if (c <= 0x20 || c == 0x7f || strchr(also, c)) one(c);
  else o += char(c);
}
int dots(const std::string &s) { // "." or "..", also as %2e; 0: neither
  int n = 0;
  for (size_t k = 0; k < s.size(); n++) {
    if (s[k] == '.') k++;
    else if (s[k] == '%' && k + 2 < s.size() && s[k + 1] == '2' && small(s[k + 2]) == 'e') k += 3;
    else return 0;
  }
  return n <= 2 ? n : 0;
}
bool number4(const std::string &s, uint64_t &v) { // an IPv4 number: 0x… in hex, 0… in octal, else decimal
  if (s.empty()) return false;
  size_t k = 0;
  int radix = 10;
  if (s.size() > 1 && s[0] == '0') radix = small(s[1]) == 'x' ? 16 : 8, k = radix == 16 ? 2 : 1;
  v = 0;
  for (; k < s.size(); k++) {
    const int d = hex(s[k]);
    if (d < 0 || d >= radix) return false;
    if (v <= 0xffffffffULL) v = v * uint64_t(radix) + uint64_t(d); // past an address: kept past it, the rest still checked
  }
  return true;
}
// A host that ends in a number is an IPv4 address as URL has it (127.1, 0x7f000001: 127.0.0.1), or no address at all
// (256.0.0.1, example.123). False: that. A name that doesn't end in a number is left as it is.
bool ipv4(std::string &host) {
  std::vector<std::string> parts{""};
  for (const char c : host) {
    if (c == '.') parts.push_back("");
    else parts.back() += c;
  }
  if (parts.back().empty() && parts.size() > 1) parts.pop_back();
  const std::string &last = parts.back();
  uint64_t v = 0;
  const bool digits = !last.empty() && last.find_first_not_of("0123456789") == last.npos;
  if (!digits && !number4(last, v)) return true; // a name
  if (parts.size() > 4) return false;
  uint64_t address = 0;
  for (size_t k = 0; k < parts.size(); k++) {
    if (!number4(parts[k], v)) return false;
    if (k + 1 < parts.size() && v > 255) return false;
    if (k + 1 == parts.size() && v >= (1ULL << (8 * (5 - parts.size())))) return false;
    address += k + 1 < parts.size() ? v << (8 * (3 - k)) : v;
  }
  host.clear();
  for (int k = 3; k >= 0; k--) host += (k < 3 ? "." : "") + std::to_string(address >> (8 * k) & 255);
  return true;
}
} // namespace

bool WebUrl::parse(std::string_view from, WebUrl &u) {
  while (!from.empty() && uint8_t(from.front()) <= 32) from.remove_prefix(1);
  while (!from.empty() && uint8_t(from.back()) <= 32) from.remove_suffix(1);
  std::string s;
  for (const char c : from) if (c != '\t' && c != '\n' && c != '\r') s += c;
  if (s.size() < 5) return false;
  for (int k = 0; k < 5; k++) if (small(s[size_t(k)]) != "http:"[k]) return false;
  size_t at = 5;
  while (at < s.size() && (s[at] == '/' || s[at] == '\\')) at++;
  size_t end = std::min(s.find_first_of("/\\?#", at), s.size());
  std::string auth = s.substr(at, end - at);
  if (const size_t x = auth.rfind('@'); x != auth.npos) auth.erase(0, x + 1);
  u = WebUrl();
  size_t colon = auth.find(':');
  if (!auth.empty() && auth[0] == '[') {
    const size_t x = auth.find(']');
    if (x == auth.npos || x < 3 || (x + 1 < auth.size() && auth[x + 1] != ':')) return false;
    for (size_t k = 1; k < x; k++) {
      if (hex(auth[k]) < 0 && auth[k] != ':' && auth[k] != '.') return false;
      u.host += small(auth[k]);
    }
    colon = x + 1 < auth.size() ? x + 1 : auth.npos;
  } else {
    for (size_t k = 0; k < std::min(colon, auth.size()); k++) {
      char c = auth[k];
      if (c == '%') {
        if (k + 2 >= auth.size() || hex(auth[k + 1]) < 0 || hex(auth[k + 2]) < 0) return false;
        c = char(hex(auth[k + 1]) * 16 + hex(auth[k + 2])), k += 2;
      }
      if (uint8_t(c) <= 32 || uint8_t(c) >= 127 || strchr("#/:<>?@[\\]^|%", c)) return false; // a name in other letters comes as xn--…
      u.host += small(c);
    }
    if (!u.host.empty() && !ipv4(u.host)) return false;
  }
  if (u.host.empty()) return false;
  if (colon != auth.npos && colon + 1 < auth.size()) {
    int p = 0;
    for (size_t k = colon + 1; k < auth.size(); k++) {
      if (auth[k] < '0' || auth[k] > '9' || (p = p * 10 + auth[k] - '0') > 65535) return false;
    }
    u.port = p ? p : 80;
  }

  const size_t hash = std::min(s.find('#', end), s.size()), ask = std::min(s.find('?', end), hash);
  std::vector<std::string> parts;
  std::string part;
  for (size_t k = end + 1; k <= std::max(ask, end + 1); k++) {
    const bool last = k >= ask;
    if (last || s[k] == '/' || s[k] == '\\') {
      if (const int n = dots(part)) {
        if (n == 2 && !parts.empty()) parts.pop_back();
        if (last) parts.push_back("");
      } else parts.push_back(part);
      part.clear();
      if (last) break;
    } else add(part, uint8_t(s[k]), "\"<>`{}^");
  }
  for (const auto &p : parts) u.path += "/" + p;
  if (ask + 1 < hash) {
    u.search = "?";
    for (size_t k = ask + 1; k < hash; k++) add(u.search, uint8_t(s[k]), "\"<>'");
  }
  return true;
}

} // namespace td
