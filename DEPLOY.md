# Deploy karne ka tareeka

- Database: MongoDB Atlas (free)
- API servers: Render (free), 3 services
- Websites: Vercel, 3 projects

Isi order mein karo. Ye setup demo ke liye hai. Asli customer ke liye Render aur Vercel dono ka paid plan lena hoga.

## 1. MongoDB Atlas

1. Free cluster (M0) banao, region **Singapore**.
2. **Database Access**: naya user banao. Password lamba ho aur sirf letters aur numbers ka ho.
3. **Network Access**: `0.0.0.0/0` add karo, kyunki Render free ka IP badalta rehta hai.
4. **Connect > Drivers** se URL copy karo. Aisa dikhega:

   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/`

Har product ka URL wahi hai, bas aakhir mein database ka naam judta hai:

| Product | URL ke aakhir mein |
|---|---|
| School | `/rft_school` |
| Hotel | `/rft_hotel` |
| Hospital | `/rft_hospital` |

## 2. Demo data Atlas mein bhejo

PowerShell mein, isi folder se. Pehli line mein apna URL daalo, **bina database ke naam ke**.

```powershell
$atlas = "mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/"
```

```powershell
$tools = "C:\Program Files\MongoDB\Tools\100\bin"
```

```powershell
foreach ($db in "rft_school","rft_hotel","rft_hospital") { & "$tools\mongodump.exe" --uri="mongodb://127.0.0.1:27017" --db=$db --archive="$db.archive"; & "$tools\mongorestore.exe" --uri="$atlas" --nsInclude="$db.*" --drop --archive="$db.archive" }
```

Dhyan do: `--drop` Atlas ke in teen databases ka purana data hata kar naya daalta hai. Asli data aane ke baad ye command dobara mat chalana.

## 3. Render par 3 API servers

1. render.com par GitHub se login karo aur repo `retelflow-products` ka access do.
2. **New > Blueprint** dabao aur ye repo chuno. `render.yaml` se teeno services apne aap ban jayengi.
3. Render ye values poochega:

| Key | Value |
|---|---|
| `MONGODB_URI` | Atlas URL, us product ke database ke naam ke saath |
| `WEB_URL` | Abhi `http://localhost:3000` daal do, step 5 mein badlenge |
| `ALLOWED_ORIGINS` | Wahi jo `WEB_URL` mein daala |
| `DATA_KEY` (sirf hotel) | `hotel/server/.env` se copy karo. Alag value daaloge to demo guests ke ID number nahi khulenge |

4. Deploy hone ke baad har API check karo: `https://<service-ka-link>/health` par `{"ok":true}` aana chahiye.

## 4. Vercel par 3 websites

```powershell
npm install -g vercel
```

```powershell
vercel login
```

Ab har product ke liye ye 4 commands. Pehle school, phir `school` ki jagah `hotel`, phir `hospital`:

```powershell
cd "C:\Users\Deepak Varshney\Desktop\retelflow-products\school\web"
```

```powershell
vercel link
```

Naam poochne par `retelflow-school` rakho. Baaki sab par Enter.

```powershell
vercel env add API_URL production
```

Value mein us product ka Render link daalo, **aakhir mein `/api` ke saath**. Example: `https://retelflow-school-api.onrender.com/api`

```powershell
vercel --prod
```

Aakhir mein website ka link milega.

## 5. Website ka link Render mein daalo

Render mein har service ke **Environment** mein `WEB_URL` aur `ALLOWED_ORIGINS` ko us product ke Vercel link se badlo. Aakhir mein `/` mat lagana. Save karne par service khud restart hogi.

Isse hotel ke guest link aur hospital ke token link sahi bante hain.

## 6. Check karo

Login wahi hain jo laptop par the:

- School: `teacher@aravalischool.example`
- Hotel: `front.desk@hotel.demo`
- Hospital: `doctor@hospital.demo`

Password us product ki `server/.env` mein `DEMO_PASSWORD` hai. Link kisi ko dene se pehle yaad rakho: is password se demo ke saare logins khulte hain, owner ka bhi.

## Problem aaye to

| Problem | Kya karna hai |
|---|---|
| Pehli baar "server is not responding" | Render free server so gaya tha. 1 minute ruk kar refresh karo |
| Hamesha "server is not responding" | Vercel mein `API_URL` check karo, aakhir mein `/api` hona chahiye. Badalne ke baad `vercel --prod` dobara chalao |
| Render log mein MongoDB error | Atlas ka password aur Network Access check karo |
| Login sahi hai par "not correct" aata hai | `MONGODB_URI` ke aakhir mein database ka naam check karo, ya step 2 dobara karo |

## Baad mein code badlo to

- API: GitHub par push karte hi Render khud deploy karega.
- Website: us product ke `web` folder mein `vercel --prod` chalao.
