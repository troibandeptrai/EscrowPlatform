"""Replay against the disposable Observer instance launched by run.cjs."""
import json
import os
import sys
from playwright.sync_api import sync_playwright, expect

settings = json.load(sys.stdin)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    for width in (1300, 375):
        t = browser.new_page(viewport={"width": width, "height": 820})
        t.set_default_timeout(5000)
        errors = []
        t.on("pageerror", lambda e: errors.append(str(e)))
        t.goto(settings["url"])
        t.fill("#key", "wrong")
        t.click("#enter")
        expect(t.locator("#error")).to_contain_text("không đúng")

        def login():
            t.fill("#key", settings["key"])
            t.click("#enter")
            expect(t.locator("#rows .tag", has_text="Chưa xem")).to_have_count(2)

        t.route("**/api/rooms",lambda route:route.abort(),times=1)
        t.fill("#key", settings["key"])
        t.click("#enter")
        t.click("#recover")
        expect(t.locator("#rows .tag", has_text="Chưa xem")).to_have_count(2)
        t.fill("#q", "demo-003")
        t.select_option("#priority", "HIGH")
        t.select_option("#progress", "REVIEWED")
        expect(t.locator("#rows")).to_contain_text("Không tìm thấy")
        t.click("#clear")
        expect(t.locator("[data-room]")).to_have_count(2)
        t.click('[data-room="ROOM-D01"]')
        expect(t.locator("#snapshot")).to_contain_text("SAMPLE-A")
        expect(t.locator("#app textarea")).to_have_count(0)
        buyer, seller = t.locator(".phone").all()
        for role in ("Buyer", "Seller"):
            t.click(f'[data-phone="{role}"]')
        expect(buyer).to_have_text("+1 202 555 0101")
        expect(seller).to_have_text("+1 202 555 0102")
        t.click('[data-phone="Buyer"]')
        expect(buyer).to_contain_text("•••")
        expect(seller).to_contain_text("0102")
        t.emulate_media(media="print")
        expect(seller).to_be_hidden()
        t.evaluate("window.dispatchEvent(new Event('beforeprint'))")
        t.emulate_media(media="screen")
        expect(seller).to_contain_text("•••")
        if width == 1300:
            t.click('[data-phone="Buyer"]')
            expect(buyer).to_contain_text("0101")
            expect(buyer).to_contain_text("•••", timeout=19000)
        sent = []
        def lose_note_response(route):
            response=route.fetch()
            sent.append(response.status)
            route.abort()
        t.route("**/api/rooms/ROOM-D01/NOTE1", lose_note_response)
        t.click("#add")
        t.click("#recover")
        expect(t.locator("#rows")).to_contain_text("1 ghi chú")
        t.click('[data-room="ROOM-D01"]')
        assert sent == [200]
        t.unroute("**/api/rooms/ROOM-D01/NOTE1")
        expect(t.locator("article", has_text="Đã đọc")).to_have_count(1)
        t.click("#add")
        expect(t.locator("#feedback")).to_contain_text("đã có")
        t.click("#done")
        expect(t.locator(".tag", has_text="Đã xem xét")).to_be_visible()
        assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
        t.click("#back")
        expect(t.locator("#rows")).to_contain_text("Đã xem xét")
        t.click("#history")
        expect(t.locator("article", has_text="Đã đọc")).to_have_count(1)
        expect(t.locator("#app")).not_to_contain_text("555 01")
        t.click("#exit")
        login()
        t.click('[data-room="ROOM-D02"]')
        expect(t.locator("#snapshot")).to_contain_text("Phòng độc lập")
        expect(t.locator("body")).not_to_contain_text("SAMPLE-A")
        t.click("#back")

        def invalid_snapshot(route):
            response = route.fetch()
            data = response.json()
            data["snapshot"]["label"] = "INVALID-LABEL"
            data["subject"] = "<b>DEMO-TEXT</b>"
            route.fulfill(response=response, json=data)

        t.route("**/api/rooms/ROOM-D01", invalid_snapshot, times=1)
        t.click('[data-room="ROOM-D01"]')
        expect(t.locator("#snapshot")).to_contain_text("Đã ẩn")
        expect(t.locator("#app")).not_to_contain_text("INVALID-LABEL")
        expect(t.locator("#app h2").first).to_have_text("<b>DEMO-TEXT</b>")
        t.click("#back")
        t.route("**/api/rooms/ROOM-D01", lambda r: r.fulfill(json={"id":"ROOM-D02"}), times=1)
        t.click('[data-room="ROOM-D01"]')
        expect(t.locator("#app")).to_contain_text("Dữ liệu phòng không hợp lệ")
        expect(t.locator("[data-phone]")).to_have_count(0)
        t.click("#back")
        t.route("**/api/history", lambda r: r.fulfill(status=401, json={}), times=1)
        t.click("#history")
        expect(t.locator("#login")).to_be_visible()
        expect(t.locator("#app")).to_be_empty()
        assert not errors, errors
        t.close()
        print("PASS: Observer browser", width, "px, privacy, filters, notes, snapshot, invalid detail, expired UI")
    browser.close()
