#!/usr/bin/env python3
"""
TripGen Pre-Deploy Smoke Test (Playwright)

Usage:
  python3 scripts/smoke-test.py                          # Full smoke test on https://tripgen.ai
  python3 scripts/smoke-test.py --skip-generation        # Fast UI/static check (no AI call)
  python3 scripts/smoke-test.py --url http://localhost:4173 --skip-generation

Optional authenticated check:
  SMOKE_EMAIL=test@example.com SMOKE_PASSWORD=secret python3 scripts/smoke-test.py
"""

import argparse
import os
import sys
import time
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright


class SmokeRunner:
    def __init__(self, base_url: str, skip_generation: bool, headed: bool):
        self.base_url = base_url.rstrip("/")
        self.skip_generation = skip_generation
        self.headed = headed
        self.failures: list[str] = []

    def check(self, name: str, condition: bool, detail: str = ""):
        status = "PASS" if condition else "FAIL"
        suffix = f" ({detail})" if detail else ""
        print(f"  [{status}] {name}{suffix}")
        if not condition:
            self.failures.append(f"{name}{suffix}")

    def check_static_assets(self):
        print("\n=== 1. Static / PWA / SEO Assets ===")
        expected = [
            ("/manifest.json", "application/json"),
            ("/robots.txt", "text/plain"),
            ("/sitemap.xml", "xml"),
            ("/sw.js", "javascript"),
            ("/favicon.ico", "icon"),
            ("/og-image.png", "image/png"),
        ]
        for path, expected_ct in expected:
            url = f"{self.base_url}{path}"
            req = urllib.request.Request(url, headers={"User-Agent": "TripGen-SmokeTest/1.0"})
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    ct = (resp.headers.get("content-type") or "").lower()
                    ok = resp.status == 200 and (expected_ct in ct or "octet-stream" in ct) and "text/html" not in ct
                    self.check(f"GET {path}", ok, f"{resp.status} {ct}")
            except Exception as e:
                self.check(f"GET {path}", False, str(e))

    def run(self) -> int:
        self.check_static_assets()

        console_errors: list[str] = []
        page_errors: list[str] = []
        failed_requests: list[str] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not self.headed)

            # --- Desktop checks ---
            print("\n=== 2. Desktop Load, Meta, Navigation & Modals (1440x900) ===")
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
            page = ctx.new_page()
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on("response", lambda r: failed_requests.append(f"{r.status} {r.url}") if r.status >= 400 else None)

            t0 = time.time()
            resp = page.goto(self.base_url, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_selector('[data-testid="trip-form-heading"]', timeout=15000)
            load_ms = int((time.time() - t0) * 1000)
            self.check("Home loads (HTTP 200)", resp is not None and resp.status == 200, f"{load_ms}ms")

            meta = page.evaluate("""() => ({
                title: document.title,
                ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content'),
                ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
                favicon: document.querySelector('link[rel*="icon"]')?.getAttribute('href'),
                formCount: document.querySelectorAll('form').length,
                overflow: document.documentElement.scrollWidth > window.innerWidth,
                scrollW: document.documentElement.scrollWidth,
                innerW: window.innerWidth,
            })""")
            self.check("No desktop horizontal overflow", not meta["overflow"], f"{meta['scrollW']}/{meta['innerW']}px")
            self.check("No <form> tags (UI rule)", meta["formCount"] == 0, f"found {meta['formCount']}")
            self.check("SEO OG tags & favicon present", bool(meta["ogTitle"] and meta["ogImage"] and meta["favicon"]))

            for tab in ["My Trips", "Journal", "Profile", "Plan"]:
                try:
                    page.get_by_role("button", name=tab, exact=False).first.click(timeout=5000)
                    page.wait_for_timeout(300)
                    self.check(f"Navigation tab '{tab}'", True)
                except Exception as e:
                    self.check(f"Navigation tab '{tab}'", False, str(e))

            # Import booking modal
            try:
                page.get_by_text("Import booking", exact=False).first.click(timeout=5000)
                page.wait_for_timeout(300)
                visible = page.get_by_text("Upload PDF or screenshot", exact=False).is_visible()
                page.keyboard.press("Escape")
                page.wait_for_timeout(200)
                close_btn = page.locator("button:has-text('×'), button[aria-label*='Close' i]")
                if close_btn.count() > 0 and close_btn.first.is_visible():
                    close_btn.first.click()
                self.check("Import booking modal opens", visible)
            except Exception as e:
                self.check("Import booking modal opens", False, str(e))

            # Optional authenticated check
            smoke_email = os.environ.get("SMOKE_EMAIL")
            smoke_password = os.environ.get("SMOKE_PASSWORD")
            if smoke_email and smoke_password:
                print("\n=== 3. Authenticated Flows ===")
                try:
                    page.get_by_role("button", name="Profile", exact=False).first.click(timeout=5000)
                    page.fill('input[type="email"]', smoke_email)
                    page.fill('input[type="password"]', smoke_password)
                    page.get_by_role("button", name="Sign In", exact=False).first.click()
                    page.wait_for_timeout(3000)
                    page.get_by_role("button", name="My Trips", exact=False).first.click()
                    page.wait_for_timeout(1000)
                    unlocked = page.locator('[data-testid="saved-trips-locked"]').count() == 0
                    self.check("Auth login unlocks My Trips", unlocked)
                    page.get_by_role("button", name="Plan", exact=False).first.click()
                except Exception as e:
                    self.check("Auth login flow", False, str(e))

            # Optional live AI trip generation
            if not self.skip_generation:
                print("\n=== 4. Live AI Trip Generation, Map, Share & Export ===")
                try:
                    page.get_by_role("button", name="Plan", exact=False).first.click(timeout=5000)
                    page.get_by_text("Tokyo & Kyoto", exact=True).first.click(timeout=5000)
                    date_placeholder = page.get_by_text("Select departure & return dates", exact=False)
                    if date_placeholder.count() > 0 and date_placeholder.first.is_visible():
                        date_placeholder.first.click(timeout=5000)
                        page.wait_for_timeout(300)
                    page.evaluate("""() => {
                        const btns = Array.from(document.querySelectorAll('button')).filter(b =>
                            !b.disabled && /^([1-9]|[12][0-9]|3[01])$/.test(b.innerText.trim()) && b.offsetParent !== null
                        );
                        if (btns.length >= 6) btns[2].click();
                    }""")
                    page.wait_for_timeout(200)
                    page.evaluate("""() => {
                        const btns = Array.from(document.querySelectorAll('button')).filter(b =>
                            !b.disabled && /^([1-9]|[12][0-9]|3[01])$/.test(b.innerText.trim()) && b.offsetParent !== null
                        );
                        if (btns.length >= 6) btns[4].click();
                    }""")
                    page.wait_for_timeout(300)

                    gen_start = time.time()
                    page.locator('[data-testid="generate-trip-btn"]').first.click(timeout=5000)
                    page.wait_for_selector(".leaflet-container", timeout=90000)
                    # Wait for streaming to complete so Share & Export are enabled
                    page.wait_for_function(
                        "() => document.querySelector('[data-testid=\"itinerary-actions\"]')?.getAttribute('data-streaming') === 'false'",
                        timeout=60000,
                    )
                    gen_sec = round(time.time() - gen_start, 2)
                    page.wait_for_timeout(1500)

                    map_info = page.evaluate("""() => {
                        const m = document.querySelector('.leaflet-container');
                        const r = m ? m.getBoundingClientRect() : null;
                        return {
                            w: r ? Math.round(r.width) : 0,
                            h: r ? Math.round(r.height) : 0,
                            tiles: document.querySelectorAll('.leaflet-tile-loaded').length,
                            markers: document.querySelectorAll('.leaflet-marker-icon, .leaflet-interactive').length,
                        };
                    }""")
                    self.check("AI itinerary & Leaflet map rendered", map_info["w"] > 200 and map_info["h"] > 200, f"{gen_sec}s, map={map_info['w']}x{map_info['h']}, tiles={map_info['tiles']}")

                    # Share modal + Escape close
                    page.locator("button:has-text('Share')").first.click(timeout=5000)
                    page.wait_for_selector('[data-testid="share-modal-heading"]', timeout=5000)
                    page.wait_for_timeout(1500)
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(300)
                    modal_closed = not page.locator('[data-testid="share-modal-heading"]').is_visible()
                    self.check("Share modal opens & closes on Escape", modal_closed)

                    # Excel export
                    with page.expect_download(timeout=5000) as dl_info:
                        page.locator("button:has-text('Export')").first.click(timeout=5000)
                    fname = dl_info.value.suggested_filename
                    self.check("Excel (.xlsx) export downloads", fname.endswith(".xlsx"), fname)
                except Exception as e:
                    self.check("Live AI trip generation flow", False, str(e))

            ctx.close()

            # --- Mobile viewport check ---
            print("\n=== 5. Mobile Viewport Check (390x844) ===")
            m_ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            m_page = m_ctx.new_page()
            m_page.goto(self.base_url, wait_until="domcontentloaded", timeout=30000)
            m_page.wait_for_selector('[data-testid="trip-form-heading"]', timeout=15000)
            m_page.wait_for_timeout(400)
            m_info = m_page.evaluate("""() => ({
                overflow: document.documentElement.scrollWidth > window.innerWidth,
                scrollW: document.documentElement.scrollWidth,
                innerW: window.innerWidth,
            })""")
            self.check("No mobile horizontal overflow", not m_info["overflow"], f"{m_info['scrollW']}/{m_info['innerW']}px")
            m_ctx.close()

            browser.close()

        print("\n=== 6. Runtime Errors ===")
        self.check("Zero console errors", len(console_errors) == 0, f"{len(console_errors)} errors")
        self.check("Zero uncaught page errors", len(page_errors) == 0, f"{len(page_errors)} errors")
        self.check("Zero failed HTTP requests (4xx/5xx)", len(failed_requests) == 0, f"{len(failed_requests)} failed")

        if self.failures:
            print(f"\nFAILED ({len(self.failures)} checks):")
            for f in self.failures:
                print(f"  - {f}")
            return 1
        print("\nALL SMOKE CHECKS PASSED!")
        return 0


def main():
    parser = argparse.ArgumentParser(description="TripGen Playwright Smoke Test")
    parser.add_argument("--url", default="https://tripgen.ai", help="Target base URL")
    parser.add_argument("--skip-generation", action="store_true", help="Skip live AI trip generation")
    parser.add_argument("--headed", action="store_true", help="Run browser in headed mode")
    args = parser.parse_args()
    sys.exit(SmokeRunner(args.url, args.skip_generation, args.headed).run())


if __name__ == "__main__":
    main()
