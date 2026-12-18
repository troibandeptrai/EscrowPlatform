"""Local browser regression for mock-only navigation and form previews.

Requires Python + Playwright + a Chromium browser. No real account or
payment actions are performed, and requests outside the local UI are blocked.
Run after building the web app with NEXT_PUBLIC_APP_MODE=mock.
"""
import argparse
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlsplit
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright


def run_ui(base, chromium_path):
    with sync_playwright() as p:
        options = {"headless": True}
        if chromium_path:
            options["executable_path"] = chromium_path
        browser = p.chromium.launch(**options)
        try:
            for width, height in [(1280, 800), (390, 844)]:
                context = browser.new_context(viewport={"width": width, "height": height})
                errors, blocked = [], []

                def route_ui(route):
                    url = urlsplit(route.request.url)
                    if (f"{url.scheme}://{url.netloc}" == base
                            and not url.path.startswith("/api/")
                            and route.request.method in ("GET", "HEAD")):
                        route.continue_()
                    else:
                        blocked.append((route.request.method, url.path))
                        route.abort()

                context.route("**/*", route_ui)
                try:
                    page = context.new_page()
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    response = page.goto(base, wait_until="networkidle")
                    assert response and response.ok
                    expect(page.locator(".prototype-ribbon")).to_contain_text("KHÔNG CÓ THANH TOÁN THẬT")
                    expect(page.get_by_role("heading", name="Thỏa thuận rõ ràng. Theo dõi từng bước.")).to_be_visible()
                    # The local prototype initializes a fresh demo identity. Never read or log its code.
                    acknowledgment = page.get_by_role("button", name="Đã lưu, tiếp tục")
                    expect(acknowledgment).to_be_visible()
                    expect(acknowledgment).to_be_disabled()
                    page.get_by_label("Tôi đã lưu mã khôi phục ở nơi an toàn.").check()
                    acknowledgment.click()
                    expect(page.locator(".modal-backdrop")).to_have_count(0)
                    page.get_by_role("link", name="Xem hướng dẫn").click()
                    expect(page).to_have_url(base + "/help")
                    expect(page.get_by_role("heading", name="Bắt đầu thật dễ dàng")).to_be_visible()
                    faq = page.locator("details.faq-item").nth(1)
                    expect(faq).not_to_have_attribute("open", "")
                    faq.locator("summary").click()
                    expect(faq).to_have_attribute("open", "")
                    faq.locator("summary").click()
                    expect(faq).not_to_have_attribute("open", "")
                    page.get_by_role("link", name="Tạo giao dịch").first.click()
                    expect(page).to_have_url(base + "/create")
                    # Empty form validation only; do not create a room.
                    page.get_by_role("button", name="Tiếp tục", exact=True).click()
                    expect(page.locator("p.inline-error[role=alert]")).to_contain_text("Nhập số tiền giao dịch hợp lệ.")
                    page.get_by_role("button", name="Quay lại", exact=True).click()
                    expect(page).to_have_url(base + "/")
                    # Exercise lookup of a bundled fictitious invite without joining.
                    page.get_by_label("Mã phòng giao dịch").fill("LP-Demo1")
                    page.get_by_role("button", name="Tiếp tục tham gia").click()
                    expect(page).to_have_url(base + "/join?code=LP-Demo1")
                    field = page.locator("input[name='join-code']")
                    expect(field).to_have_value("LP-Demo1")
                    field.fill("invalid")
                    page.get_by_role("button", name="Tiếp tục", exact=True).click()
                    expect(page.locator("p.inline-error[role=alert]")).to_contain_text("Mã phòng không hợp lệ")
                    field.fill("LP-Demo1")
                    page.get_by_role("button", name="Tiếp tục", exact=True).click()
                    expect(page.get_by_role("heading", name="Xem thông tin phòng")).to_be_visible()
                    expect(page.get_by_text("Giao dịch mẫu để thử tham gia phòng", exact=True)).to_be_visible()
                    page.get_by_role("button", name="Đổi mã phòng").click()
                    expect(page.get_by_role("heading", name="Nhập mã phòng")).to_be_visible()
                    page.get_by_role("button", name="Quay lại trang chủ").click()
                    expect(page).to_have_url(base + "/")
                    assert not errors, f"Browser JS errors: {errors}"
                    assert not blocked, f"Unexpected non-UI requests: {blocked}"
                    print(f"PASS: {width}x{height} navigation, FAQ, validation, synthetic invite preview, return; no external/API writes", flush=True)
                finally:
                    context.close()
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium", help="Existing Chromium executable (optional)")
    args = parser.parse_args()
    web = Path(__file__).resolve().parents[1] / "apps" / "web"
    next_cli = web / "node_modules" / "next" / "dist" / "bin" / "next"
    if not (web / ".next" / "BUILD_ID").is_file():
        raise SystemExit("Build the mock frontend first.")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = os.environ.copy()
    env.pop("DATABASE_URL", None)
    env.update(NEXT_PUBLIC_APP_MODE="mock", NEXT_PUBLIC_API_BASE_URL="/api/v1",
               NEXT_TELEMETRY_DISABLED="1")
    with tempfile.TemporaryFile() as log:
        process = subprocess.Popen(["node", str(next_cli), "start", "--hostname", "127.0.0.1", "--port", str(port)],
                                   cwd=web, env=env, stdout=log, stderr=subprocess.STDOUT)
        try:
            for _ in range(100):
                if process.poll() is not None:
                    raise RuntimeError("Local UI exited before startup.")
                try:
                    with urlopen(base, timeout=1) as response:
                        if response.status == 200:
                            break
                except OSError:
                    time.sleep(.3)
            else:
                raise RuntimeError("Local UI did not start.")
            run_ui(base, args.chromium)
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=10)


if __name__ == "__main__":
    main()
