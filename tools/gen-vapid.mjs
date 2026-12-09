/* =====================================================================
   توليد مفاتيح إشعارات (VAPID) لمشروع الحضانة.
   شغّله على جهازك:   node tools/gen-vapid.mjs

   بيطبع مفتاحين:
     VAPID_PUBLIC_KEY  → المفتاح العام (بيظهر للمتصفح عادي)
     VAPID_PRIVATE_KEY → المفتاح الخاص (سري: ميتحطش في الموقع ولا يتشير)

   حطهم في: Supabase → Edge Functions → Secrets (أو: supabase secrets set ...)
   وبعد ما تخلص، اقفل الترمنال وامسح أي ملف كتبت فيه المفاتيح.
   ===================================================================== */
import { generateKeyPairSync, createECDH } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

/* المفتاحين من صيغة JWK مباشرة — أضمن طريقة ومفيش أي قص للـ DER */
const jwkPub = publicKey.export({ format: 'jwk' });
const jwkPriv = privateKey.export({ format: 'jwk' });

const b64u = (buf) => Buffer.from(buf).toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* المفتاح العام لازم يبقى 65 بايت: 0x04 || X || Y */
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwkPub.x, 'base64url'), Buffer.from(jwkPub.y, 'base64url')]);
const priv = Buffer.from(jwkPriv.d, 'base64url');

/* تأكيد إن الاتنين بيتطابقوا قبل ما نطبع أي حاجة */
const check = createECDH('prime256v1');
check.setPrivateKey(priv);
if (check.getPublicKey().toString('base64url') !== b64u(pub)) {
  console.error('خطأ: المفتاح الخاص مش مطابق للمفتاح العام. متستخدمش الناتج ده.');
  process.exit(1);
}

console.log('');
console.log('VAPID_PUBLIC_KEY=' + b64u(pub));
console.log('VAPID_PRIVATE_KEY=' + b64u(priv));
console.log('');
console.log('حط الاتنين في أسرار الدالة send-push. المفتاح الخاص ميتحطش في الموقع ولا في جيت هاب.');
