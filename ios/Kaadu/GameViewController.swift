import UIKit
import WebKit

/// Shows the game full screen. The page itself keeps clear of the notch and the home bar (viewport-fit=cover).
final class GameViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    static let home = URL(string: "https://huxsiraj-gif.github.io/shai-digu/")!
    static let background = UIColor(red: 0x14 / 255.0, green: 0x15 / 255.0, blue: 0x18 / 255.0, alpha: 1)
    /// The game reads this to know it runs in the iPhone app (it shows "iPhone app 1.0" under the version).
    static let appVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"

    private var web: WKWebView!

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.applicationNameForUserAgent = "KaaduiOS/\(GameViewController.appVersion)"
        config.websiteDataStore = .default() // names, scores and the score sheet stay on the phone between visits

        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = GameViewController.background
        web.scrollView.backgroundColor = GameViewController.background
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsBackForwardNavigationGestures = false
        web.allowsLinkPreview = false
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        web.load(URLRequest(url: GameViewController.home))
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    // Links that leave the game (email, phone, other websites) open in their own apps.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.allow); return }
        let inside = url.host == GameViewController.home.host || ["about", "blob", "data"].contains(url.scheme ?? "")
        if inside { decisionHandler(.allow); return }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    // A link meant for a new window opens outside the app.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { UIApplication.shared.open(url) }
        return nil
    }

    // No internet when the game opens: a simple page with a Try again button.
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let home = GameViewController.home.absoluteString
        webView.loadHTMLString("""
        <html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
        <body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#141518;color:#efede7;font:17px -apple-system,sans-serif;text-align:center">
        <div style="font-size:44px">🂡</div><b>No internet connection</b><span style="opacity:.7;padding:0 30px">Kaadu needs the internet to open. Check your connection, then try again.</span>
        <a href="\(home)" style="margin-top:8px;padding:12px 26px;border-radius:999px;background:#e8b645;color:#20180a;font-weight:700;text-decoration:none">Try again</a>
        </body></html>
        """, baseURL: nil)
    }

    // The game's own pop-ups (in case a page uses alert or confirm).
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }
}
