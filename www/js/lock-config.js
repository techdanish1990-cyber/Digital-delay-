/* ============================================================================
   LOCK build ki settings (sirf "lock" version me use hoti hain).
   Mustafa bhai, yahan sirf ye 3 cheezein badalni hoti hain:
     1) whatsapp : apna WhatsApp number, country code ke saath, bina + aur bina space (India: 91 + number).
     2) price    : app ki qeemat (rupees). Poori app me ye ek hi jagah se aati hai.
     3) QR image : apna payment QR photo www/img/pay-qr.jpg ki jagah rakh do (same naam, JPG).
   publicKey ko haath mat lagana: ye activation code check karne wali chaabi hai (private chaabi sirf code-generator tool me hai).
   discountSecret ko bhi haath mat lagana: isse chhote discount codes (TBM10-K7Q2) ki jaanch hoti hai. Isko badloge to purane discount code band ho jayenge
   aur tools/discount-generator.html dobara banana padega (node tools/build-discount-generator.js). Ye secret app me hona zaroori hai (offline jaanch),
   isliye APK ko reverse engineer karne wala isse nikal sakta hai - yahan ye manzoor hai.
   Badalne ke baad app dobara build karni padti hai.
   ============================================================================ */
window.DD_LOCK = window.DD_LOCK || {
  price: 299,
  whatsapp: '919395646388',
  qr: 'img/pay-qr.jpg',
  publicKey: 'df7df12535508d5a1c58118bb80c7191cca44b3ab4236bfd11cf37a19de38615',
  discountSecret: 'ebac15e54892e3290c20828543f49dae7d029b22ee1c2874fc3fca5cbe2f854b'
};
