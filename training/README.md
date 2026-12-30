# Badi AI (LLM): chunna, sikhana, lagana

App LLM ke bina bhi poori chalti hai. LLM tab kaam aati hai jab chhota model sawal na samjhe. Woh **jawab nahi likhti**, sirf chunti hai ki user hamare sawalon me se kya pooch raha hai. Jawab hamesha data ya aapke FAQ se aata hai. Khud likhne par 0.8B model ne jaanch me "booth me mobile le ja sakte hain" jaisi galat baatein likhi thi.

## Tareeka 1: taiyaar model lagana

Admin panel → **AI models** → Badi AI me yeh bharein:

| | |
|---|---|
| Naam | Qwen3.5 0.8B |
| Link | `https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/6ab461498e2023f6e3c1baea90a8f0fe38ab64d0/Qwen3.5-0.8B-Q4_K_M.gguf` |
| SHA256 | `bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517` |
| Size | `532517120` |
| RAM | 4 |

## Tareeka 2: apna sikhaya hua model (free, Google Colab)

Tab karein jab Sawal inbox se lagbhag 500 sawal sikha chuke hon.

1. Admin panel → AI models → **Training data export**. Isme kisi asli voter ka data nahi hota.
2. [colab.research.google.com](https://colab.research.google.com) → Upload → `finetune_colab.ipynb`
3. Runtime → Change runtime type → **T4 GPU**
4. Cells ek-ek karke chalayein. Notebook khud batata hai kab file deni hai aur kab ruk kar score dekhna hai.
5. Aakhir me link, SHA256 aur size chhapte hain. Unhe admin panel me daalein. Phones agli baar online aane par naya model dikhayenge.

## Lagane se pehle PC par jaanch

```powershell
node training\llm-eval.ts                                                # sirf chhota model
node training\llm-eval.ts data\llm\bin\llama-server.exe <model.gguf> -v  # LLM ke saath
```

60 mushkil sawal poochta hai aur batata hai ki app me LLM ke bina aur LLM ke saath kitne jawab sahi honge.

Nateeja (Dec 2026, 60 mushkil sawal):

| | Seedha sahi | Galat | "Samajh nahi aaya" |
|---|---|---|---|
| Sirf chhota model | 39 | 6 | 15 (13 me sahi jawab sujhav me, ek tap par) |
| Qwen3.5 0.8B ke saath | 47 | 13 | 0 |
| Qwen3.5 2B ke saath (1.3GB) | 40 | 6 | 14 |

Isliye abhi salah: **LLM band rakhein**. 0.8B galat jawab bhi badhata hai, 2B lagbhag har baar "koi nahi" kehta hai. 533MB ka download itne se fayde ke layak nahi. Tareeka 2 se sikhane ke baad dobara jaanchein.

## Files

- `seed.json`: chhote model ke shuruaati sawal
- `eval.json`: sirf jaanch ke liye. **Inhe kabhi seed me na daalein**, warna accuracy jhoothi ho jayegi
- `faqs.json`: FAQ drafts, pehli baar admin banane par panel me jate hain
