#!/usr/bin/env python3
"""Parse Hackage 01-index.tar.gz + core library Hoogle docs into JSONL / SQLite / frontend index.

Usage: python3 scripts/build_hackage_data.py
Inputs : data/hackage/01-index.tar.gz, data/hackage/packages.json, data/hackage/docs/<pkg>.txt
Outputs: data/hackage/packages-full.jsonl, data/hackage/core-signatures.jsonl,
         data/hackage/hackage.sqlite, data/hackage/stats.json, public/data/hackage-index.json
"""
import html, json, os, re, sqlite3, tarfile, time
from collections import Counter, defaultdict

ROOT = "/home/box/haskell-learning"
TOP_PACKAGES = int(os.environ.get("HACKAGE_TOP_PACKAGES", "1500"))
HD = os.path.join(ROOT, "data/hackage")
CORE = ["base", "containers", "mtl", "transformers", "bytestring", "text", "random",
        "directory", "filepath", "time", "array", "deepseq", "stm", "async", "vector",
        "aeson", "parsec", "QuickCheck", "megaparsec", "optparse-applicative"]

def vkey(v):
    return tuple(int(x) if x.isdigit() else -1 for x in v.split("."))

# ---------------- cabal parsing ----------------
FIELD_RE = re.compile(r"^([A-Za-z][A-Za-z0-9-]*)\s*:\s?(.*)$")
SECTION_RE = re.compile(r"^(library|executable|test-suite|benchmark|foreign-library|common|source-repository|flag|custom-setup)\b\s*(.*)$", re.I)

FIELD_RE = re.compile(r"^([A-Za-z][A-Za-z0-9-]*)\s*:\s?(.*)$")
SECTION_RE = re.compile(r"^(library|executable|test-suite|benchmark|foreign-library|common|source-repository|flag|custom-setup)\b\s*(.*)$", re.I)
COND_RE = re.compile(r"^(if\b|elif\b|else\b|\})", re.I)
SECTIONS = ("library", "executable", "test-suite", "benchmark", "foreign-library", "common", "source-repository", "flag", "custom-setup")

KNOWN_FIELDS = set("""cabal-version name version license license-file license-files copyright maintainer author
stability homepage package-url bug-reports synopsis description category tested-with build-type data-files
data-dir extra-source-files extra-doc-files extra-tmp-files extra-bundled-libraries type build-depends
exposed-modules other-modules hs-source-dirs default-language default-extensions other-extensions extensions
ghc-options ghc-prof-options ghc-shared-options hugs-options nhc98-options includes install-includes
include-dirs c-sources cxx-sources cmm-sources js-sources asm-sources frameworks extra-libraries
extra-ghci-libraries extra-lib-dirs cc-options cxx-options cpp-options ld-options pkgconfig-depends
build-tools build-tool-depends if else elif autogen-modules autogen-includes
main-is reexported-modules signatures virtual-modules mixins visibility public-sub-libraries
location tag branch subdir module import-dirs x-revision spec-version source-repository""".split())

def parse_cabal(text):
    """Return list of (section, section_name, field, value); handles layout and brace syntax."""
    out = []
    section, sname = "top", ""
    cur = None
    for raw in text.splitlines():
        line = raw.rstrip("\r")
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        if stripped in ("}", "};"):
            cur = None
            section, sname = "top", ""
            continue
        indented = line[0] in " \t"
        m = SECTION_RE.match(stripped)
        if m and not (indented and m.group(1).lower() not in SECTIONS):
            section = m.group(1).lower()
            sname = m.group(2).strip().rstrip("{").strip()
            cur = None
            continue
        if COND_RE.match(stripped):
            cur = None
            continue
        m = FIELD_RE.match(stripped)
        if m and m.group(1).lower() in KNOWN_FIELDS:
            cur = [section, sname, m.group(1).lower(), [m.group(2).strip()]]
            out.append(cur)
            continue
        if cur is not None:
            cur[3].append(stripped)
    res = []
    for sec, sn, k, vals in out:
        v = "\n".join(vals).strip()
        v = re.sub(r"\n{3,}", "\n\n", v)
        res.append((sec, sn, k, v))
    return res

def split_list(v):
    items, buf, depth = [], "", 0
    for ch in v:
        if ch in "{(":
            depth += 1
        elif ch in "})":
            depth = max(0, depth - 1)
        if (ch == "," and depth == 0) or ch == "\n":
            if buf.strip():
                items.append(buf.strip())
            buf = ""
        else:
            buf += ch
    if buf.strip():
        items.append(buf.strip())
    return items

DEP_RE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9-]*)")

def dep_name(d):
    m = DEP_RE.match(d.strip())
    if not m:
        return None
    n = m.group(1)
    if n.lower() in ("if", "else", "elif", "buildable"):
        return None
    return n

def split_modules(v):
    items = []
    for part in re.split(r"[,\n\s]+", v):
        p = part.strip()
        if p and re.match(r"^[A-Za-z]", p):
            items.append(p)
    return items

def build_packages():
    versions = defaultdict(set)
    latest = {}  # name -> (vkey, version, membername)
    preferred = {}
    tf = tarfile.open(os.path.join(HD, "01-index.tar.gz"), "r:gz")
    total_cabal = 0
    members = {}
    for m in tf:
        parts = m.name.split("/")
        if len(parts) != 3:
            continue
        name, ver, fn = parts
        if fn == name + ".cabal":
            total_cabal += 1
            versions[name].add(ver)
            k = vkey(ver)
            if name not in latest or k > latest[name][0]:
                latest[name] = (k, ver, m.name)
        elif fn == "preferred-versions":
            pass
    # second pass: read latest cabal contents
    want = {v[2]: n for n, v in latest.items()}
    contents = {}
    tf2 = tarfile.open(os.path.join(HD, "01-index.tar.gz"), "r:gz")
    for m in tf2:
        if m.name in want:
            f = tf2.extractfile(m)
            contents[want[m.name]] = f.read().decode("utf-8", "replace")
    pkgs = []
    failed = []
    for name in sorted(latest, key=str.lower):
        _, ver, _ = latest[name]
        text = contents.get(name)
        if text is None:
            failed.append(name); continue
        try:
            fields = parse_cabal(text)
        except Exception as e:
            failed.append(name + ": " + repr(e)); continue
        top = {}
        for sec, sn, k, v in fields:
            if sec == "top" and k not in top:
                top[k] = v
        repos = []
        cur = None
        for sec, sn, k, v in fields:
            if sec == "source-repository":
                if cur is None or cur.get("_kind") != sn or k == "type" and "type" in cur:
                    if cur: repos.append(cur)
                    cur = {"_kind": sn}
                cur[k] = v
        if cur: repos.append(cur)
        repo_urls = []
        for r in repos:
            u = r.get("location")
            if u and u not in repo_urls:
                repo_urls.append(u)
        deps = []
        dep_names = []
        exposed = []
        for sec, sn, k, v in fields:
            if k == "build-depends":
                for d in split_list(v):
                    dn = dep_name(d)
                    if dn is None:
                        continue
                    d = re.sub(r"\s+", " ", d)
                    if d not in deps:
                        deps.append(d)
                    if dn and dn not in dep_names:
                        dep_names.append(dn)
            elif k == "exposed-modules":
                for d in split_modules(v):
                    if d not in exposed:
                        exposed.append(d)
        if not top.get("name"):
            failed.append(name)
        pkgs.append({
            "name": name,
            "version": ver,
            "cabal_version_field": top.get("version"),
            "version_count": len(versions[name]),
            "versions": sorted(versions[name], key=vkey),
            "synopsis": top.get("synopsis", ""),
            "description": top.get("description", ""),
            "category": top.get("category", ""),
            "license": top.get("license", ""),
            "author": top.get("author", ""),
            "maintainer": top.get("maintainer", ""),
            "homepage": top.get("homepage", ""),
            "bug_reports": top.get("bug-reports", ""),
            "source_repositories": repo_urls,
            "build_depends": deps,
            "dependencies": dep_names,
            "exposed_modules": exposed,
            "cabal_spec_version": top.get("cabal-version", ""),
            "hackage_url": f"https://hackage.haskell.org/package/{name}",
            "docs_url": f"https://hackage-content.haskell.org/package/{name}/docs/",
        })
    return pkgs, total_cabal, sum(len(v) for v in versions.values()), failed

# ---------------- hoogle docs parsing ----------------
def clean_doc(lines):
    txt = []
    for l in lines:
        l = re.sub(r"^-- ?", "", l)
        txt.append(l)
    s = "\n".join(txt).strip("\n")
    s = html.unescape(s)
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()

DECL_KEYWORDS = ("module ", "data ", "newtype ", "type ", "class ", "instance ", "pattern ", "infixl", "infixr", "infix ")

def split_name_sig(decl):
    # split on ' :: ' outside parens not needed; first ' :: '
    i = decl.find(" :: ")
    if i < 0:
        return decl.strip(), ""
    return decl[:i].strip(), decl[i + 4:].strip()

def classify(decl):
    for kw, kind in (("module ", "module"), ("type family", "type_family"), ("data family", "data_family"),
                     ("type instance", "type_instance"), ("data instance", "data_instance"),
                     ("newtype ", "newtype"), ("data ", "data"), ("type ", "type"), ("class ", "class"),
                     ("instance ", "instance"), ("pattern ", "pattern"), ("infixl", "fixity"),
                     ("infixr", "fixity"), ("infix ", "fixity")):
        if decl.startswith(kw):
            return kind
    return None

def type_name(decl, kind):
    body = decl
    body = re.sub(r"^(type family|data family|type instance|data instance|newtype|data|type|class)\s+", "", body)
    body = body.split(" where")[0]
    if kind == "class":
        # drop context
        if "=>" in body:
            body = body.split("=>", 1)[1]
    body = body.split("=")[0].strip()
    m = re.match(r"^(\([^)]*\)|\[[^\]]*\]|[^\s(]+)", body)
    return m.group(1) if m else body

def parse_hoogle(pkg, path):
    lines = open(path, encoding="utf-8", errors="replace").read().split("\n")
    entries = []
    doc_buf = []
    module = None
    version = None
    last_type = None
    in_class_block = False
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i]
        s = line.strip()
        if s.startswith("--"):
            if s.startswith("-- |") or s.startswith("-- |"):
                doc_buf.append(s)
            elif doc_buf and (s.startswith("--") ):
                doc_buf.append(s)
            i += 1
            continue
        if not s:
            i += 1
            continue
        if s.startswith("@"):
            if s.startswith("@version"):
                version = s.split(None, 1)[1].strip()
            doc_buf = []
            i += 1
            continue
        if s in ("}", "};"):
            in_class_block = False
            i += 1
            continue
        indented = line[0] in " \t"
        decl = s
        # gather continuation lines (rare)
        while i + 1 < n and lines[i + 1].startswith(" ") and lines[i + 1].strip() and not lines[i + 1].strip().startswith("--") and not lines[i + 1].strip().startswith("type ") and lines[i + 1].strip() not in ("}",):
            i += 1
            decl += " " + lines[i].strip()
        kind = classify(decl)
        doc = clean_doc(doc_buf)
        doc_buf = []
        if kind == "module":
            module = decl[len("module "):].strip()
            entries.append(dict(package=pkg, module=module, kind="module", name=module, signature="", doc=doc))
            last_type = None
        elif kind == "fixity":
            pass
        elif kind == "instance":
            entries.append(dict(package=pkg, module=module, kind="instance", name=decl, signature=decl, doc=doc))
        elif kind in ("data", "newtype", "type", "class", "type_family", "data_family", "type_instance", "data_instance"):
            nm = type_name(decl, kind)
            entries.append(dict(package=pkg, module=module, kind=kind + ("_assoc" if indented else ""), name=nm, signature=decl, doc=doc))
            if kind in ("data", "newtype", "data_family"):
                last_type = nm
            else:
                last_type = None
        elif kind == "pattern":
            nm, sig = split_name_sig(decl[len("pattern "):])
            entries.append(dict(package=pkg, module=module, kind="pattern", name=nm, signature=sig, doc=doc))
        else:
            nm, sig = split_name_sig(decl)
            if not sig:
                i += 1
                continue
            # constructor if RHS ends with the last data type? simpler: constructor names start upper or ':' or are (..)
            base = nm
            k2 = "function"
            if indented:
                k2 = "class_method"
            elif last_type is not None:
                first = base.lstrip("[(")[:1]
                if first.isupper() or first == ":" :
                    k2 = "constructor"
            entries.append(dict(package=pkg, module=module, kind=k2, name=nm, signature=sig, doc=doc, **({"parent": last_type} if k2 == "constructor" else {})))
        i += 1
    return entries, version

def main():
    t0 = time.time()
    pkgs, total_cabal, distinct_versions, failed = build_packages()
    names_json = [x["packageName"] for x in json.load(open(os.path.join(HD, "packages.json")))]
    with open(os.path.join(HD, "packages-full.jsonl"), "w", encoding="utf-8") as f:
        for p in pkgs:
            f.write(json.dumps(p, ensure_ascii=False) + "\n")

    sigs = []
    core_stats = {}
    core_versions = {}
    for pkg in CORE:
        path = os.path.join(HD, "docs", pkg + ".txt")
        if not os.path.exists(path):
            core_stats[pkg] = None; continue
        entries, ver = parse_hoogle(pkg, path)
        core_versions[pkg] = ver
        mods = set(e["module"] for e in entries if e["module"])
        kinds = Counter(e["kind"] for e in entries)
        core_stats[pkg] = {"version": ver, "modules": len(mods), "entries": len(entries), "by_kind": dict(kinds)}
        sigs.extend(entries)
    with open(os.path.join(HD, "core-signatures.jsonl"), "w", encoding="utf-8") as f:
        for e in sigs:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")

    # reverse dependency counts (how many packages depend on X)
    rdep = Counter()
    for p in pkgs:
        for d in set(p["dependencies"]):
            rdep[d] += 1

    db = os.path.join(HD, "hackage.sqlite")
    if os.path.exists(db):
        os.remove(db)
    con = sqlite3.connect(db)
    c = con.cursor()
    c.executescript("""
    CREATE TABLE packages(
      name TEXT PRIMARY KEY, version TEXT, version_count INTEGER, synopsis TEXT, description TEXT,
      category TEXT, license TEXT, author TEXT, maintainer TEXT, homepage TEXT, bug_reports TEXT,
      source_repositories TEXT, build_depends TEXT, dependencies TEXT, exposed_modules TEXT,
      hackage_url TEXT, docs_url TEXT, reverse_deps INTEGER);
    CREATE TABLE package_versions(name TEXT, version TEXT, PRIMARY KEY(name, version));
    CREATE TABLE signatures(
      id INTEGER PRIMARY KEY, package TEXT, package_version TEXT, module TEXT, kind TEXT, name TEXT,
      signature TEXT, doc TEXT, parent TEXT);
    """)
    for p in pkgs:
        c.execute("INSERT INTO packages VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            p["name"], p["version"], p["version_count"], p["synopsis"], p["description"], p["category"],
            p["license"], p["author"], p["maintainer"], p["homepage"], p["bug_reports"],
            json.dumps(p["source_repositories"], ensure_ascii=False), json.dumps(p["build_depends"], ensure_ascii=False),
            json.dumps(p["dependencies"], ensure_ascii=False), json.dumps(p["exposed_modules"], ensure_ascii=False),
            p["hackage_url"], p["docs_url"], rdep.get(p["name"], 0)))
        c.executemany("INSERT OR IGNORE INTO package_versions VALUES (?,?)", [(p["name"], v) for v in p["versions"]])
    c.executemany("INSERT INTO signatures(package, package_version, module, kind, name, signature, doc, parent) VALUES (?,?,?,?,?,?,?,?)",
                  [(e["package"], core_versions.get(e["package"]), e["module"], e["kind"], e["name"], e["signature"], e["doc"], e.get("parent")) for e in sigs])
    c.executescript("""
    CREATE INDEX idx_packages_category ON packages(category);
    CREATE INDEX idx_packages_rdeps ON packages(reverse_deps DESC);
    CREATE INDEX idx_sig_name ON signatures(name);
    CREATE INDEX idx_sig_module ON signatures(package, module);
    CREATE INDEX idx_sig_kind ON signatures(kind);
    """)
    try:
        c.execute("CREATE VIRTUAL TABLE signatures_fts USING fts5(name, module, signature, doc, content='signatures', content_rowid='id')")
        c.execute("INSERT INTO signatures_fts(rowid, name, module, signature, doc) SELECT id, name, module, signature, doc FROM signatures")
        c.execute("CREATE VIRTUAL TABLE packages_fts USING fts5(name, synopsis, description, content='packages', content_rowid='rowid')")
        c.execute("INSERT INTO packages_fts(rowid, name, synopsis, description) SELECT rowid, name, synopsis, description FROM packages")
        fts = True
    except sqlite3.OperationalError as e:
        fts = str(e)
    con.commit()

    # frontend index
    cats = Counter()
    for p in pkgs:
        for cat in [x.strip() for x in p["category"].split(",") if x.strip()]:
            cats[cat] += 1
    by_name = {p["name"]: p for p in pkgs}
    core_set = set(CORE)
    ranked = sorted(pkgs, key=lambda p: -rdep.get(p["name"], 0))
    selected = []
    seen = set()
    for p in ranked:
        if len(selected) >= TOP_PACKAGES and p["name"] not in core_set:
            continue
        selected.append(p); seen.add(p["name"])
    for nme in CORE:
        if nme in by_name and nme not in seen:
            selected.append(by_name[nme])
    # per-category top packages
    by_cat = defaultdict(list)
    for p in ranked:
        for cat in [x.strip() for x in p["category"].split(",") if x.strip()][:1]:
            by_cat[cat].append(p)
    categories = []
    for cat, cnt in cats.most_common():
        categories.append({"category": cat, "count": cnt,
                           "top": [p["name"] for p in by_cat.get(cat, [])[:8]]})

    def compact_pkg(p):
        syn = p["synopsis"]
        return {"n": p["name"], "v": p["version"], "vc": p["version_count"], "s": syn[:160],
                "c": p["category"], "l": p["license"], "r": rdep.get(p["name"], 0)}

    groups = {}
    for e in sigs:
        if e["kind"] == "instance":
            continue
        key = (e["package"], e["kind"], e["name"], e["signature"])
        g = groups.get(key)
        if g is None:
            g = groups[key] = {"e": e, "mods": [], "doc": e["doc"]}
        if e["module"] and e["module"] not in g["mods"]:
            g["mods"].append(e["module"])
        if not g["doc"] and e["doc"]:
            g["doc"] = e["doc"]
    INTERNAL = ("GHC.", "Data.Text.Internal", "Data.ByteString.Internal", "Data.Vector.Internal")
    def mod_rank(m):
        return (m.startswith(INTERNAL), m.count("."), len(m))
    sig_out = []
    for (pkg, kind, name, sig), g in groups.items():
        mods = sorted(g["mods"], key=mod_rank)
        d = {"p": pkg, "m": mods[0] if mods else None, "k": kind, "n": name}
        if len(mods) > 1:
            d["ms"] = mods[1:]
        if sig and kind != "module":
            d["t"] = sig[:300]
        if g["doc"]:
            d["d"] = re.sub(r"\s+", " ", g["doc"].split("\n\n")[0]).strip().lstrip("|").strip()[:140]
        sig_out.append(d)
    sig_out.sort(key=lambda d: (CORE.index(d["p"]), d["m"] or "", d["n"]))

    kinds_all = Counter(e["kind"] for e in sigs)
    stats = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "source": {"index": "https://hackage.haskell.org/01-index.tar.gz", "packages_json": "https://hackage.haskell.org/packages/.json",
                   "docs": "https://hackage.haskell.org/package/<pkg>/docs/<pkg>.txt"},
        "hackage_packages_total": len(pkgs),
        "packages_json_count": len(names_json),
        "cabal_files_total_all_versions": total_cabal,
        "distinct_package_versions": distinct_versions,
        "parsed_cabal_packages": len([p for p in pkgs if p["cabal_version_field"]]),
        "failed_packages": failed,
        "core_libraries": len([k for k, v in core_stats.items() if v]),
        "core_modules": len(set((e["package"], e["module"]) for e in sigs if e["module"])),
        "core_entries_total": len(sigs),
        "core_by_kind": dict(kinds_all),
        "core_per_package": core_stats,
        "categories_total": len(cats),
        "popularity_metric": "reverse_deps = number of Hackage packages whose latest .cabal lists this package in build-depends",
    }
    index = {
        "stats": {k: v for k, v in stats.items() if k not in ("failed_packages",)},
        "core_packages": [{"name": k, "version": core_versions.get(k), "modules": sorted(set(e["module"] for e in sigs if e["package"] == k and e["module"])),
                           "hackage_url": f"https://hackage.haskell.org/package/{k}"} for k in CORE if core_stats.get(k)],
        "signatures": sig_out,
        "packages": [compact_pkg(p) for p in sorted(selected, key=lambda p: -rdep.get(p["name"], 0))],
        "categories": categories,
        "fields": {"packages": {"n": "name", "v": "latest version", "vc": "version count", "s": "synopsis", "c": "category", "l": "license", "r": "reverse deps"},
                   "signatures": {"p": "package", "m": "module", "k": "kind", "n": "name", "t": "signature/declaration", "d": "doc summary"}},
    }
    os.makedirs(os.path.join(ROOT, "public/data"), exist_ok=True)
    outp = os.path.join(ROOT, "public/data/hackage-index.json")
    json.dump(index, open(outp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    stats["frontend_index_packages"] = len(index["packages"])
    stats["frontend_index_signatures"] = len(sig_out)
    stats["sqlite_fts5"] = fts
    stats["elapsed_sec"] = round(time.time() - t0, 1)
    json.dump(stats, open(os.path.join(HD, "stats.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps({k: v for k, v in stats.items() if k != "core_per_package"}, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
