"""Verify delayed startup, focus and OK on a busy offline Miruro-like page."""
from pathlib import Path

grid = """<!doctype html><title>Miruro</title>
<style>
body{background:#142033;color:#fff;margin:20px;font:18px Arial}
main{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin-top:20px}
a{display:flex;align-items:center;justify-content:center;background:#273650;
  color:white;height:200px;text-decoration:none;border-radius:10px}
</style><button>Menu</button><input placeholder="Search Anime"><main></main>
<script>
function catalog() {
  document.querySelector('main').innerHTML=Array.from({length:480},(_,i)=>
    '<a href="/info/card-'+i+'/show">Title '+i+'</a>').join('');
}
catalog();
window.reads=0;
const rect=Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect=function(){if(this.tagName==='A')reads++;return rect.call(this)}
window.key=code=>!document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
  {bubbles:true,composed:true,cancelable:true,key:'Unidentified',keyCode:code,which:code}));
</script>"""


def test_catalog(browser):
    page = browser.new_page(viewport={"width":1280, "height":720})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(4000)
    page.route("**/*", lambda route: route.fulfill(body=grid, content_type="text/html"))
    page.goto("https://miruro.cx/")
    # Load the adapter into an already-rendered page, outside the init script.
    session = page.context.new_cdp_session(page)
    adapter = (Path(__file__).resolve().parents[1] / "dist/remote-test.js").read_text()
    result = session.send("Runtime.evaluate", {"expression": adapter})
    assert "exceptionDetails" not in result, result.get("exceptionDetails")
    page.wait_for_selector("#miruro-tv-home")
    # Replacing a UI host must not leave invisible keyboard handlers.
    page.evaluate("""() => {
      document.getElementById('mr-remote').remove();
      document.getElementById('miruro-tv-home').remove();
      window.dispatchEvent(new Event('miruro-tv-restore'));
    }""")
    page.wait_for_selector("#miruro-tv-home")
    assert page.locator("#mr-remote[data-tv-input]").count() == 1
    page.evaluate("key(13)")
    assert page.evaluate("document.activeElement.textContent") == "Title 0"
    assert page.locator("#ring").is_visible()
    stats = page.evaluate("""() => {
      reads=0;
      const start=performance.now();
      const handled=[39,39,40,37,38,39,40,39].map(key);
      return {reads, handled, selected:document.activeElement.textContent,
        elapsed:Math.round((performance.now()-start)*10)/10, y:scrollY};
    }""")
    print('Catalog navigation', stats)
    assert all(stats["handled"]) and stats["selected"] == "Title 9" and stats["y"] == 0, stats
    assert stats["reads"] < 1200, "Each key appears to rescan the grid"
    assert page.evaluate("key(10009)")
    page.get_by_text("Miruro TV home", exact=True).wait_for()
    page.evaluate("key(10009)")
    page.evaluate("key(13)")
    page.wait_for_url("https://miruro.cx/info/card-9/show")
    # Browse must wait for asynchronously rendered posters rather than
    # leaving the remote pointed at a header button or an empty document.
    page.goto("https://www.miruro.cx/")
    page.evaluate("document.querySelector('main').replaceChildren()")
    session.send("Runtime.evaluate", {"expression": adapter})
    page.evaluate("key(13)")
    page.evaluate("catalog()")
    page.wait_for_function("document.activeElement.textContent==='Title 0'")
    page.evaluate("key(39)")
    assert page.evaluate("document.activeElement.textContent") == "Title 1"
    assert not errors, errors
    page.close()
