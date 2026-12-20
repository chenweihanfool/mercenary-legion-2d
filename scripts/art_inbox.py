#!/usr/bin/env python3
"""美術收件匣：把網頁版 Gemini 生的英雄立繪收進遊戲（需求單 003）。

流程見 docs/art/inbox.md。三個子指令：

  todo [數量]        列出還沒畫的英雄，產生可以直接貼進網頁版 Gemini 的提示詞
                     （同時寫到 <收件匣>/prompts.md）
  prompt <id> [--next]  印出某位英雄的提示詞（--next 是同一串接著畫的版本）
  ingest             把收件匣裡的圖轉成規格（640×960 JPG、≤200KB）放到名冊路徑，
                     原檔移到 <收件匣>/done/，並重做受影響批次的預覽拼圖
  preview NN [NN…]   重做指定批次的預覽拼圖 docs/art/previews/003-batch-NN.jpg

收件匣預設是 repo 根目錄的 art-inbox/（不進 git），可用 --inbox 改。
"""
from __future__ import annotations

import argparse
import colorsys
import glob
import hashlib
import io
import json
import os
import re
import shutil
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BATCH_GLOB = os.path.join(ROOT, "docs", "art", "requests", "003-batch-*.json")
PREVIEW_DIR = os.path.join(ROOT, "docs", "art", "previews")
DEFAULT_INBOX = os.path.join(ROOT, "art-inbox")

W, H = 640, 960
MAX_BYTES = 200 * 1024
IMG_EXT = (".png", ".jpg", ".jpeg", ".webp")
ID_RE = re.compile(r"(?<![0-9a-z])(h\d{3})(?![0-9])", re.I)
BG = (24, 24, 28)  # 透明圖合成用的底色

STYLE_REFS = [
    "public/assets/heroes/hero_valkyrie.jpg",
    "public/assets/heroes/hero_samurai.jpg",
    "public/assets/heroes/hero_dancer.jpg",
]
ROSTER = os.path.join(ROOT, "public", "prototypes", "opus-legion", "data", "roster.json")

# ---------- 差異化提示詞 ----------
# 使用者 2026-12-20：「感覺立繪都太像了」「起碼衣服換一下」。同勢力的描述原本只差髮色眼色，
# 這裡用名冊的職業、性格、能力值、個人配色，加上依英雄 id 固定挑選的細節，拉開衣服、臉、姿勢的差異。
# 挑選用 id 的雜湊，同一位英雄每次產生的提示詞都一樣。

# 款式只描述上半身與整體風格；下身、外層、武器、領口另外挑，避免互相矛盾
OUTFIT_BY_CLASS = {
    "lancer": ["全身板甲", "半身胸甲配護腰", "重型肩甲的騎士裝", "鱗甲戰袍", "儀仗式華麗鎧甲"],
    "blade": ["輕胸甲", "緊身戰鬥服", "長大衣式戰袍", "單肩甲配護腰", "皮革背心的劍士裝", "長外套配護手"],
    "archer": ["輕皮甲", "遊俠獵裝", "無袖背心式輕裝配長護臂", "獵裝短外套", "輕鏈甲"],
    "mage": ["長袍", "短版法袍", "學者長袍", "披肩式魔導師禮服", "符文刺繡的旅行法師裝"],
    "priest": ["祭司長袍", "輕甲聖袍", "披肩禮服式祭服", "修女式長袍配聖徽", "巡禮者長袍"],
}
WEAPON_BY_CLASS = {   # 只在批次描述寫「A或B」時才用
    "lancer": ["長槍", "長戟", "騎槍", "斧槍"],
    "blade": ["長劍", "雙刀", "雙劍", "細劍"],
    "archer": ["長弓", "反曲弓", "十字弓", "短弓"],
    "mage": ["法杖", "魔導書", "水晶法球", "短杖"],
    "priest": ["聖杖", "聖典", "權杖", "鈴杖"],
}
NECK = ["高領", "立領", "圍巾", "V 領內襯", "毛皮領", "披肩領"]
LOWER = ["長褲配長靴", "短裙甲配過膝長襪", "及膝戰裙配長靴", "寬褲綁腿", "開衩戰裙配長靴"]
LOWER_ROBE = ["長袍下擺及地", "開衩長袍下擺配長靴", "及膝下擺配長靴", "下擺內搭長褲配長靴"]
OUTER = ["長披風", "單肩短披風", "不披披風", "兜帽斗篷", "腰後垂掛的飄帶"]
ACCESSORY = ["腰包與皮帶", "斜背肩帶", "護符項鍊", "耳飾與手環", "頭飾或髮簪", "手套與護腕"]
ACCENTS = ["金色", "銀白", "黑色", "暖色撞色", "寶石紅", "翡翠綠", "紫晶色", "古銅色"]
FACE = ["鵝蛋臉", "圓臉", "瓜子臉", "下顎線條分明的英氣臉", "略帶稚氣的臉"]
EYES = ["杏眼", "鳳眼", "下垂眼", "上挑的貓眼", "大而圓的眼睛"]
AGE = ["十八歲左右的少女", "二十出頭的年輕女性", "二十多歲的成熟女性", "三十歲左右的成熟大姐姐"]
POSE = ["持武器備戰", "正面直視鏡頭", "回眸側身", "微仰角的英姿", "施展技能的動態瞬間",
        "舉起武器", "手按胸前", "邁步向前"]
VIEW = ["遠景開闊", "近處建築或景物的局部", "戰場一角", "有前景遮擋的景深構圖"]
PERSONALITY = {
    "brave": ("勇猛", ["自信的大笑", "咬牙的戰意", "爽朗的笑容"]),
    "opport": ("機敏", ["狡黠的微笑", "挑眉的從容", "俏皮的眨眼"]),
    "steady": ("沉穩", ["平靜堅定的眼神", "淡淡的微笑", "專注的表情"]),
    "schemer": ("謀略", ["意味深長的淺笑", "銳利審視的眼神", "冷淡的神情"]),
    "guard": ("守護", ["溫柔而堅毅的表情", "關切的眼神", "安心的微笑"]),
}


def _pick(hid, salt, options):
    h = int(hashlib.md5(f"{hid}:{salt}".encode()).hexdigest(), 16)
    return options[h % len(options)]


def color_name(hexs):
    """把 #rrggbb 轉成大略的中文色名。"""
    if not isinstance(hexs, str):
        return ""
    hx = hexs.strip().lstrip("#")
    if len(hx) != 6:
        return ""
    try:
        r, g, b = (int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4))
    except ValueError:
        return ""
    h, l, sat = colorsys.rgb_to_hls(r, g, b)
    if sat < 0.15 or l < 0.08 or l > 0.93:
        return "黑" if l < 0.2 else "白" if l > 0.85 else "銀灰" if l > 0.5 else "深灰"
    names = [(15, "紅"), (40, "橙"), (65, "金黃"), (90, "黃綠"), (150, "綠"), (190, "青"),
             (235, "藍"), (265, "靛"), (300, "紫"), (340, "洋紅"), (361, "紅")]
    deg = h * 360
    base = next(n for d, n in names if deg < d)
    return ("深" if l < 0.3 else "淺" if l > 0.7 else "") + base


_roster_cache = None


def load_roster():
    global _roster_cache
    if _roster_cache is None:
        with open(ROSTER, encoding="utf-8") as f:
            r = json.load(f)
        _roster_cache = ({h["id"].lower(): h for h in r["heroes"]},
                         {fx["id"]: fx for fx in r["factions"]}, r["classes"])
    return _roster_cache


def hero_traits(hid, role=""):
    """回傳這位英雄的差異化描述（多行字串）；名冊裡找不到就回傳空字串。
    role 是批次清單的原始描述：裡面已經寫明具體武器（不是「A或B」）時就不另外指定武器。"""
    heroes, factions, classes = load_roster()
    h = heroes.get(hid.lower())
    if not h:
        return ""
    hid = h["id"]
    cls = h.get("cls", "blade")
    st = h.get("stats", {})
    look = h.get("look", {})
    title = h.get("title", "")
    pers_name, exprs = PERSONALITY.get(h.get("pers"), ("", ["自然的表情"]))

    outfit = _pick(hid, "outfit", OUTFIT_BY_CLASS.get(cls, OUTFIT_BY_CLASS["blade"]))
    weapon = _pick(hid, "weapon", WEAPON_BY_CLASS.get(cls, WEAPON_BY_CLASS["blade"]))
    if "雙" in title and cls == "blade":
        weapon = _pick(hid, "dual", ["雙刀", "雙劍", "一長一短的雙刃"])
    m = re.search(r"手持([^；;，,]*)", role)
    if m and "或" not in m.group(1):
        weapon = ""
    body = []
    if st.get("str", 0) >= 85:
        body.append("身形結實、看得出鍛鍊過的肌肉線條")
    elif st.get("str", 100) < 50:
        body.append("身形纖細")
    if st.get("int", 0) >= 85:
        body.append("知性的氣質")
    if st.get("cha", 0) >= 90:
        body.append("華麗耀眼、存在感強")
    if st.get("lea", 0) >= 88:
        body.append("有統帥的威嚴")
    colors = [c for c in (color_name(look.get("mail")), color_name(look.get("accent")),
                          color_name(look.get("cape"))) if c]
    if len(colors) == 3 and len(set(colors)) == 1:   # 同勢力常常三色一樣，補一個個人點綴色
        colors[1] = _pick(hid, "accent", [c for c in ACCENTS if c.rstrip("色") not in colors[0]])
    robe = cls in ("mage", "priest")
    lower_opts = LOWER_ROBE if robe else LOWER
    if outfit.startswith("短版"):   # 短版法袍不配及地下擺
        lower_opts = [x for x in lower_opts if "及地" not in x and "開衩長袍" not in x]
    lower = _pick(hid, "lower", lower_opts)
    outer = _pick(hid, "outer", OUTER)
    outer_label = "外層或飾布" if outer == "不披披風" else "披風或外層"
    lines = [
        f"稱號：{title}（造型要讓人看得出這個稱號）" if title else "",
        f"服裝款式：{outfit}；{_pick(hid, 'neck', NECK)}、{lower}、{outer}、{_pick(hid, 'acc', ACCESSORY)}",
        f"這位的配色：主色{colors[0]}、點綴{colors[1]}、{outer_label}{colors[2]}" if len(colors) == 3 else "",
        f"武器：{weapon}" if weapon else "",
        f"人物：{_pick(hid, 'age', AGE)}，{_pick(hid, 'face', FACE)}、{_pick(hid, 'eyes', EYES)}"
        + (f"，{'、'.join(body)}" if body else ""),
        f"性格{pers_name}，表情：{_pick(hid, 'expr', exprs)}" if pers_name else f"表情：{exprs[0]}",
        f"姿勢：{_pick(hid, 'pose', POSE)}；背景取景：{_pick(hid, 'view', VIEW)}",
    ]
    return "\n".join(l for l in lines if l)


def build_prompt(item, first=True):
    """item 是批次清單的 {id, file, prompt}。first=True 給新對話（附參考圖），False 給同一串接著畫。"""
    traits = hero_traits(item["id"], item["prompt"])
    role = item["prompt"]
    if first:
        head = ["請照附上參考圖的「畫風」畫一張全新角色的遊戲英雄立繪。參考圖只看畫風，"
                "不要照參考圖的臉、髮型、衣服和姿勢。",
                "畫風：半寫實動漫厚塗、細緻服飾與金屬反光、主題背景與光粒子。"]
    else:
        head = ["下一位：同樣的畫風，但這是完全不同的人。臉型、服裝款式、配色、姿勢都要跟前面幾位明顯不同，"
                "不要沿用前一張的衣服。"]
    body = [
        "構圖：直式 2:3，女性英雄，腰部以上到大腿，臉在畫面上方約 1/4～1/3 處，不要貼邊。",
        f"角色與勢力：{role}",
        "勢力的服裝描述是識別元素（主色調、紋章、材質），款式照下面這位自己的設定，不要每位都穿同一套。",
    ]
    if traits:
        body.append(traits)
    body.append("不要：文字、浮水印、簽名、邊框、裸露；不要跟既有遊戲或動畫角色一模一樣。")
    return "\n".join(head + body)


# 舊版固定樣板，留給外部腳本相容；新流程用 build_prompt
PROMPT_TEMPLATE = """請照附上的參考圖的畫風畫一張全新角色的遊戲英雄立繪（不要畫參考圖裡的人）。
畫風：半寫實動漫厚塗、細緻服飾與金屬反光、主題背景與光粒子，跟參考圖一致。
構圖：直式 2:3，女性英雄，腰部以上到大腿的 3/4 側身立繪，臉在畫面上方約 1/4～1/3 處，不要貼邊。
角色：{prompt}
不要：文字、浮水印、簽名、邊框、裸露；不要跟既有遊戲或動畫角色一模一樣。"""


# ---------- 名冊 ----------

def load_batches():
    """回傳 [(批次號 'NN', [ {id,file,prompt}, ... ]), ...]，依批次號排序。"""
    out = []
    for path in sorted(glob.glob(BATCH_GLOB)):
        m = re.search(r"003-batch-(\d+)\.json$", path)
        if not m:
            continue
        with open(path, encoding="utf-8") as f:
            out.append((m.group(1), json.load(f)))
    return out


def hero_index(batches):
    idx = {}
    for nn, items in batches:
        for it in items:
            idx[it["id"].lower()] = (nn, it)
    return idx


def hero_name(item):
    return item["prompt"].split("：", 1)[0].strip()


def is_done(item):
    return os.path.exists(os.path.join(ROOT, item["file"]))


# ---------- todo ----------

def cmd_todo(args):
    batches = load_batches()
    todo = [(nn, it) for nn, items in batches for it in items
            if not is_done(it) and (not args.batch or nn in args.batch)]
    total = len(todo)
    todo = todo[: args.count]
    if not todo:
        print("沒有缺圖的英雄。")
        return 0
    lines = [
        "# 網頁版 Gemini 立繪提示詞",
        "",
        "每 3～5 位開一次新對話：新對話的第一位先上傳一兩張畫風參考圖，再貼提示詞；同一串後面幾位改貼「接著畫」版本。",
        "參考圖（任選，只拿來定畫風）：" + "、".join(STYLE_REFS) + "。不要用同勢力已交的立繪當參考，會被照抄臉和衣服。",
        "下載後檔名改成英雄 id（例如 h105.png），放回這個資料夾，再跑：",
        "`python3 scripts/art_inbox.py ingest`",
        "",
    ]
    for nn, it in todo:
        lines += [f"## {it['id']}　{hero_name(it)}（批次 {nn}）", "",
                  "新對話版：", "```", build_prompt(it, first=True), "```", "",
                  "接著畫版：", "```", build_prompt(it, first=False), "```", ""]
    text = "\n".join(lines)
    os.makedirs(args.inbox, exist_ok=True)
    out = os.path.join(args.inbox, "prompts.md")
    with open(out, "w", encoding="utf-8") as f:
        f.write(text)
    print(text)
    print(f"（共缺 {total} 位，這次列出 {len(todo)} 位；已寫到 {out}）")
    return 0


# ---------- ingest ----------

def fit_portrait(im, bottom_trim):
    """裁成 2:3 再縮到 640×960。太寬就左右置中裁；太高就偏上裁，保住臉。"""
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        rgba = im.convert("RGBA")
        base = Image.new("RGBA", rgba.size, BG + (255,))
        im = Image.alpha_composite(base, rgba)
    im = im.convert("RGB")
    if bottom_trim > 0:
        im = im.crop((0, 0, im.width, max(1, round(im.height * (1 - bottom_trim)))))
    w, h = im.size
    target = W / H
    if w / h > target:            # 太寬
        nw = round(h * target)
        x0 = (w - nw) // 2
        im = im.crop((x0, 0, x0 + nw, h))
    elif w / h < target:          # 太高
        nh = round(w / target)
        y0 = round((h - nh) * 0.2)
        im = im.crop((0, y0, w, y0 + nh))
    small = im.width < W
    return im.resize((W, H), Image.LANCZOS), small


def encode_jpg(im):
    for q in range(85, 49, -5):
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=q, optimize=True)
        if buf.tell() <= MAX_BYTES:
            return buf.getvalue(), q
    raise RuntimeError("品質降到 50 仍超過 200KB")


def inbox_files(inbox):
    files = [os.path.join(inbox, n) for n in os.listdir(inbox)
             if n.lower().endswith(IMG_EXT) and os.path.isfile(os.path.join(inbox, n))]
    return sorted(files, key=lambda p: (os.path.getmtime(p), p))


def cmd_ingest(args):
    if not os.path.isdir(args.inbox):
        print(f"收件匣不存在：{args.inbox}")
        return 1
    idx = hero_index(load_batches())
    files = inbox_files(args.inbox)
    if not files:
        print("收件匣沒有圖。")
        return 0

    assign = [s.strip().lower() for s in args.assign.split(",") if s.strip()] if args.assign else []
    named, unnamed = [], []
    errors = []
    for p in files:
        found = sorted({x.lower() for x in ID_RE.findall(os.path.basename(p))})
        if len(found) > 1:
            errors.append(f"{os.path.basename(p)}：檔名裡有好幾個 id（{'、'.join(found)}），請只留一個")
        elif found:
            named.append((p, found[0]))
        else:
            unnamed.append((p, None))

    if unnamed:
        if len(assign) != len(unnamed):
            errors.append(
                f"有 {len(unnamed)} 張檔名沒有英雄 id（"
                + "、".join(os.path.basename(p) for p, _ in unnamed)
                + f"），--assign 給了 {len(assign)} 個 id；兩邊數量要一樣"
                "（照檔案修改時間由舊到新對應），或把檔名改成 id。")
        else:
            unnamed = [(p, assign[i]) for i, (p, _) in enumerate(unnamed)]
    elif assign:
        errors.append(f"給了 --assign，但收件匣裡沒有檔名缺 id 的圖（--assign 的 id 沒用到）")

    jobs = named + (unnamed if not errors else [])
    seen = {}
    for p, hid in jobs:
        if hid not in idx:
            errors.append(f"{os.path.basename(p)}：{hid} 不在任何 003 批次清單裡")
        elif hid in seen:
            errors.append(f"{hid} 同時對到 {os.path.basename(seen[hid])} 和 {os.path.basename(p)}")
        elif is_done(idx[hid][1]) and not args.force:
            errors.append(f"{hid} 已經有圖（{idx[hid][1]['file']}），要覆蓋請加 --force")
        seen[hid] = p
    if errors:
        print("沒有處理任何檔案，請先修正：")
        for e in errors:
            print("  - " + e)
        return 1

    # 第一階段：全部先在記憶體裡轉好，任何一張失敗就整批不寫
    ready = []
    for p, hid in jobs:
        nn, it = idx[hid]
        try:
            with Image.open(p) as src:
                im, small = fit_portrait(src, args.bottom_trim)
                src_size = ImageOps.exif_transpose(src).size
            data, q = encode_jpg(im)
        except Exception as e:  # noqa: BLE001 — 壞檔、壓不下 200KB 都在這裡擋
            errors.append(f"{os.path.basename(p)}：{e}")
            continue
        ready.append((p, hid, nn, it, src_size, small, data, q))
    if errors:
        print("沒有處理任何檔案，請先修正：")
        for e in errors:
            print("  - " + e)
        return 1

    # 第二階段：寫檔、搬原檔
    done_dir = os.path.join(args.inbox, "done")
    touched = set()
    for p, hid, nn, it, src_size, small, data, q in ready:
        note = "（裁切後寬度不足 640，有放大，畫質可能偏糊）" if small else ""
        if args.dry_run:
            print(f"[試跑] {os.path.basename(p)} {src_size[0]}×{src_size[1]} → {it['file']}  "
                  f"q{q} {len(data)//1024}KB {note}")
            continue
        dest = os.path.join(ROOT, it["file"])
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)
        os.makedirs(done_dir, exist_ok=True)
        base, ext = os.path.splitext(f"{hid}_{os.path.basename(p)}")
        target, n = os.path.join(done_dir, base + ext), 2
        while os.path.exists(target):
            target, n = os.path.join(done_dir, f"{base}_{n}{ext}"), n + 1
        shutil.move(p, target)
        touched.add(nn)
        print(f"{hid} {hero_name(it)}：{src_size[0]}×{src_size[1]} → {it['file']}  "
              f"q{q} {len(data)//1024}KB {note}")

    if touched and not args.no_preview:
        for nn in sorted(touched):
            print("預覽拼圖：" + build_preview(nn))
    return 0


# ---------- preview ----------

def find_font(size):
    cands = [
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/truetype/arphic/uming.ttc",
        "C:/Windows/Fonts/msjh.ttc",
        "C:/Windows/Fonts/mingliu.ttc",
        "/System/Library/Fonts/PingFang.ttc",
    ]
    for c in cands:
        if not os.path.exists(c):
            continue
        # .ttc 內含多個字型，優先挑繁中（TC）那個
        fallback = None
        for i in range(8):
            try:
                f = ImageFont.truetype(c, size, index=i)
            except OSError:
                break
            fallback = fallback or f
            if "TC" in " ".join(f.getname()) or "TW" in " ".join(f.getname()):
                return f, True
        if fallback:
            return fallback, True
    return ImageFont.load_default(), False


def build_preview(nn):
    batches = dict(load_batches())
    if nn not in batches:
        raise SystemExit(f"找不到批次 {nn}")
    items = batches[nn]
    cols, tw, th, pad, lab = 5, 320, 480, 16, 40
    rows = (len(items) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw + (cols + 1) * pad,
                              rows * (th + lab) + (rows + 1) * pad), (24, 24, 28))
    draw = ImageDraw.Draw(sheet)
    font, cjk = find_font(22)
    for i, it in enumerate(items):
        x = pad + (i % cols) * (tw + pad)
        y = pad + (i // cols) * (th + lab + pad)
        path = os.path.join(ROOT, it["file"])
        if os.path.exists(path):
            with Image.open(path) as im:
                sheet.paste(im.convert("RGB").resize((tw, th), Image.LANCZOS), (x, y))
        else:
            draw.rectangle((x, y, x + tw - 1, y + th - 1), fill=(48, 48, 56))
            msg = "待補畫" if cjk else "TODO"
            draw.text((x + tw // 2, y + th // 2), msg, fill=(200, 200, 200), font=font, anchor="mm")
        label = f"{it['id']} {hero_name(it)}" if cjk else it["id"]
        draw.text((x + tw // 2, y + th + lab // 2), label, fill=(235, 235, 235), font=font, anchor="mm")
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    out = os.path.join(PREVIEW_DIR, f"003-batch-{nn}.jpg")
    sheet.save(out, "JPEG", quality=85, optimize=True)
    return os.path.relpath(out, ROOT)


def cmd_prompt(args):
    idx = hero_index(load_batches())
    hid = args.id.lower()
    if hid not in idx:
        print(f"{args.id} 不在任何 003 批次清單裡")
        return 1
    print(build_prompt(idx[hid][1], first=not args.next))
    return 0


def cmd_preview(args):
    known = dict(load_batches())
    nns = [nn.zfill(2) for nn in args.batches]
    bad = [nn for nn in nns if nn not in known]
    if bad:
        print("找不到批次：" + "、".join(bad))
        return 1
    for nn in nns:
        print(build_preview(nn))
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="美術收件匣（需求單 003 英雄立繪）")
    ap.add_argument("--inbox", default=DEFAULT_INBOX, help="收件匣資料夾（預設 repo 的 art-inbox/）")
    sub = ap.add_subparsers(dest="cmd", required=True)

    t = sub.add_parser("todo", help="列出缺圖英雄並產生提示詞")
    t.add_argument("count", nargs="?", type=int, default=10)
    t.add_argument("--batch", nargs="*", help="只列這些批次（例如 03 04）")
    t.set_defaults(func=cmd_todo)

    g = sub.add_parser("ingest", help="把收件匣的圖收進名冊")
    g.add_argument("--assign", help="檔名沒有 id 的圖，照修改時間由舊到新對應的 id，逗號分隔")
    g.add_argument("--force", action="store_true", help="覆蓋已經有的立繪")
    g.add_argument("--bottom-trim", type=float, default=0.04,
                   help="先切掉底部的比例，去掉角落浮水印（預設 0.04，0 表示不切）")
    g.add_argument("--dry-run", action="store_true", help="只列出會怎麼處理，不寫檔")
    g.add_argument("--no-preview", action="store_true", help="不重做預覽拼圖")
    g.set_defaults(func=cmd_ingest)

    q = sub.add_parser("prompt", help="印出某位英雄的提示詞")
    q.add_argument("id")
    q.add_argument("--next", action="store_true", help="同一串對話接著畫的版本")
    q.set_defaults(func=cmd_prompt)

    p = sub.add_parser("preview", help="重做批次預覽拼圖")
    p.add_argument("batches", nargs="+")
    p.set_defaults(func=cmd_preview)

    args = ap.parse_args(argv)
    if args.cmd == "todo" and args.count < 1:
        ap.error("todo 的數量要 ≥ 1")
    if args.cmd == "ingest" and not (0 <= args.bottom_trim < 0.5):
        ap.error("--bottom-trim 要在 0 到 0.5 之間（0 表示不切）")
    if args.cmd == "todo" and args.batch:
        args.batch = [b.zfill(2) for b in args.batch]
    args.inbox = os.path.abspath(os.path.expanduser(args.inbox))
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
