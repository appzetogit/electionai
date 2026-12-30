# Election Sarthi

Voter apne phone par Hindi, English ya Hinglish me apne booth, voter details, ward ke aankde aur voting ke baare me poochta hai. App **bina internet** chalti hai, pehla login bhi.

| Folder | Kya hai |
|---|---|
| `shared/` | AI ka dimaag: naam milana, sawal samajhna, jawab banana. Backend aur app dono yahi code chalate hain |
| `backend/` | Server (Fastify + MongoDB Atlas). Upload ki hui Excel files `backend/data/` me rehti hain |
| `admin/` | Admin panel (React + Mantine) |
| `app/` | Android app (React Native 0.87) |
| `training/` | Sikhane ke sawal, jaanch ke sawal, FAQ drafts, Colab notebook |

## MongoDB Atlas

Database ka pata aur password sirf `backend/.env` me hai (`MONGODB_URI`). Yeh file git me nahi jati.

- Atlas > **Network Access** me sirf apne PC/server ka IP rakhein. `0.0.0.0/0` ho to hata dein, warna password milte hi koi bhi kahin se poori voter list khol sakta hai.
- Password badalna ho: Atlas > Database Access > Edit > naya password, phir `backend/.env` me wahi likh kar server dobara chalayein. Password me `@ : / ? # %` na rakhein.
- Free (M0) me 512MB milta hai. Ek ward 10MB se kam leta hai.
- Server ko internet chahiye, phone ki app ko nahi.

## Pehli baar chalana

Node 24+ chahiye. Is PC par sab install ho chuka hai; naye PC par pehle `backend` aur `admin` me `npm install`, aur `app` me `npm run setup` chalayein.

```powershell
cd admin;   npm run build
cd ..\backend
npm run admin:create -- admin     # password poochega (kam se kam 10 akshar)
npm start                         # http://127.0.0.1:4000
```

Browser me http://127.0.0.1:4000 kholein, phir:

1. **Excel upload** → `Ward_33(1).xlsx` → jaanch dekhein → **Lagayein**. AI model apne aap ban jayega.
2. **Booths** → 10 booths ke English naam likhein.
3. **FAQ** → har draft jaanch kar publish karein. Nagar nigam chunav ke niyam State Election Commission (Rajasthan) se milayein.
4. **Candidates** → ummeedwar jodein.

## App phone par

Phone me Developer options → USB debugging chalu karke USB se jodein.

```powershell
adb install -r app\android\app\build\outputs\apk\release\app-universal-release.apk
```

App live server se judti hai (`app/src/config.ts`). PC ke server par test karna ho to wahan localhost likhein aur `adb reverse tcp:4000 tcp:4000` chalayein.

APK dobara banana, **voter list, FAQ ya candidates badalne ke baad bhi**:

```powershell
cd backend; npm run offline:apk      # list ko band karke APK me rakhta hai, 3-4 minute
cd ..\app\android; .\gradlew assembleRelease
```

### Bina internet login

- APK ke andar voter list hai. Har record us voter ke naam + voter card ke aakhri 4 ank se bani chaabi se alag band hai (`backend/src/vault.ts`, `Vault.kt`). APK kholne par koi naam ya voter ID nahi dikhta.
- **Seema:** 4 ank ki chaabi chhoti hai. Jaankaar aadmi achhe computer se saare andaze laga kar list nikaal sakta hai, aur ek baar banti APK wapas nahi li ja sakti. Offline login me poora voter card number maangne se yeh raasta band hoga.
- Internet aate hi app khud server se jud kar taaza jaankari le leti hai. Purani APK me purani list rehti hai.
- Jin voters ka EPIC list me nahi hai, woh login nahi kar sakte. Offline login Android 8 ya naye par chalta hai.
- `app/android/app/src/main/assets/offline/` git me nahi jata. Ise public jagah na dalein.

Code badalte hue turant dekhne ke liye: `cd app; npm start`, aur doosri window me `npm run android`.

## Election AI: bolkar baat karna

Home → **Election AI** phone call jaisi screen hai: AI bolti hai, phir khud sunti hai. "Report bana do" ya ginti ke baad "haan" kehne par PDF banti hai, jise khol ya WhatsApp par bhej sakte hain.

- Jawab wahi `shared/` wala AI deta hai jo chat me hai. Report me sirf ginti hoti hai, kisi voter ka naam nahi.
- **Internet ho** to Google sunta hai. **Internet na ho** ya Google fail ho to APK ke andar ka Vosk sunta hai (`Voice.kt`). Vosk sirf Hindi samajhta hai aur Google se zyada galat sunta hai: uske apne test me 21-25% shabd galat.
- Vosk ka Hindi model (44MB) `npm run setup` laata hai. Sirf yahi chahiye ho to `cd app; node scripts/vosk-model.mjs`. Git me nahi jata.
- Bolne wali awaaz phone ki apni Hindi awaaz hai (Google Text-to-speech). Na ho to app use download karne ka button dikhati hai.
- Mic koi shabd baar-baar galat sune ("बूथ" ko "बुध") to use `shared/normalize.ts` ke `heard()` me jodein.

## AI kaise seekhta hai

- Voter ka naam, booth, serial **hamesha data se** aata hai, AI se nahi. AI sirf yeh samajhta hai ki poocha kya gaya hai.
- Excel, FAQ ya sikhaya hua sawal badalte hi naya model apne aap banta hai.
- Naya model un sawalon par jaancha jata hai jo usne kabhi nahi dekhe. 85% se kam ho, ya purane se saaf kharab ho (91 me se 4 se zyada sawal), to publish nahi hota.
- **Har hafte:** Sawal inbox kholein aur na samjhe sawalon ka sahi jawab chunein. AI isi se behtar hota hai.

Badi AI (LLM) ke liye [training/README.md](training/README.md) dekhein.

## Jaanch

```powershell
cd backend; npm test; npm run typecheck
```

`offline.test.ts` app ka asli code chala kar dekhta hai ki login ke baad internet band ho, app dobara khule, tab bhi jawab milte hain.

Baaki test asli Excel ko isi PC par bane temporary MongoDB me dalte hain, jo test ke baad mit jata hai. Atlas ko nahi chhoote. Pehli baar chalane par MongoDB ki file download ho sakti hai.

## Public karne se pehle

- [ ] Voter list ko public app me use karne ki **ijazat** pakki karein, aur vakil se DPDP Act ke niyam samjhein.
- [ ] **Privacy policy** me likhein: jo sawal AI na samjhe woh bina naam ke hamesha server par aate hain. App me ise band karne ya apna data hatane ka button nahi hai; data hatane ki request admin panel → Users se poori karein.
- [ ] Privacy policy aur Play Store ke Data safety form me yeh bhi: Election AI me internet par boli hui **awaaz Google ke paas jati hai**.
- [ ] Server VPS par **HTTPS** ke peeche: `backend/.env` me `HTTPS=1` aur `TRUST_PROXY=1`. Phir `app/src/config.ts` me naya pata likh kar APK banayein.
- [ ] Apni **signing key** banayein. Abhi release APK debug key se sign hoti hai; Play Store use nahi lega.
- [ ] Database ka **password badlein** aur Atlas Network Access me sirf server ka IP rakhein.
- [ ] Privacy policy ka page.
- [ ] Logo me **tiranga aur Ashok Chakra** hai. App/brand me inke istemal par kaanoon hai (Emblems and Names Act 1950), aur Play Store aisi app ko sarkaari samajh kar rok sakta hai. Vakil se poochein, ya public version ke liye bina jhande wala logo banayein.
- [ ] Backup: free Atlas me automatic backup nahi hota. `mongodump` se roz backup lein, ya paid cluster lein. `backend/data/` bhi saath rakhein.

`*.xlsx` aur `data/` git me kabhi nahi jate. Inhe WhatsApp ya email par bhi na bhejein.
