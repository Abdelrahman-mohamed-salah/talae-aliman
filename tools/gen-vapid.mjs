/* =====================================================================
   توليد مفاتيح إشعارات (VAPID) لمشروع الحضانة.
   شغّله على جهازك:   node tools/gen-vapid.mjs

   بيطبع مفتاحين:
     VAPID_PUBLIC_KEY  → المفتاح العام (بيظهر للمتصفح عادي)
     VAPID_PRIVATE_KEY → المفتاح الخاص (سري: ميتحطش في الموقع ولا يتشير)

   حطهم في: Supabase → Edge Functions → Secrets (أو: supabase secrets set ...)
   وبعد ما تخلص، اقفل الترمنال وامسح أي ملف كتبت فيه المفاتيح.
   ===================================================================== */
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

const spki = publicKey.export({ format: 'der', type: 'spki' });
const pkcs8 = privateKey.export({ format: 'der', type: 'pkcs8' });

const pub = spki.subarray(spki.length - 65);    /* 0x04 || X || Y */
const priv = pkcs8.subarray(pkcs8.length - 32); /* المفتاح الخاص */

const b64u = (buf) => Buffer.from(buf).toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

console.log('');
console.log('VAPID_PUBLIC_KEY=' + b64u(pub));
console.log('VAPID_PRIVATE_KEY=' + b64u(priv));
console.log('');
console.log('حط الاتنين في أسرار الدالة send-push. المفتاح الخاص ميتحطش في الموقع ولا في جيت هاب.');
