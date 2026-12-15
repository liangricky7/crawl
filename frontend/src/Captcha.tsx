import { WebView } from 'react-native-webview';

// Cloudflare Turnstile, the CAPTCHA Supabase checks on email sign-up and sign-in (Authentication → Attack Protection).
// No site key set = CAPTCHA is off: the widget hides and calls go without a token.
const siteKey = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY;
export const captchaOn = !!siteKey;

// The page pretends to live on the backend's host, so that host must be in the widget's Hostname list.
const baseUrl = 'https://129.212.180.36.sslip.io';
const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script></head>
<body style="margin:0;background:transparent">
<div class="cf-turnstile" data-sitekey="${siteKey}" data-size="flexible" data-theme="light"
  data-callback="ok" data-expired-callback="gone" data-error-callback="fail"></div>
<script>
const post = t => window.ReactNativeWebView.postMessage(t);
function ok(t) { post(t); }
function gone() { post(''); }
function fail(code) { post('error:' + code); }
</script></body></html>`;

// Tokens work once and expire after 5 minutes: remount (change its key) after each auth call for a fresh one.
export function Captcha({ onToken }: { onToken: (t: string) => void }) {
  if (!captchaOn) return null;
  // error codes: developers.cloudflare.com/turnstile/troubleshooting/client-side-errors
  const read = (m: string) => m.startsWith('error:') ? (console.warn('Turnstile', m), onToken('')) : onToken(m);
  return (
    <WebView source={{ html, baseUrl }} onMessage={e => read(e.nativeEvent.data)} scrollEnabled={false}
      // Turnstile's inner frame is about:srcdoc; the default (http/https only) hands it to the OS and the check never runs
      originWhitelist={['https://*', 'about:*']}
      // its wrapper defaults to flex: 1, which is 0 tall in the sign-in card: give the wrapper the height
      containerStyle={{ flex: 0, height: 66 }} style={{ backgroundColor: 'transparent' }} accessibilityLabel="Security check" />
  );
}
