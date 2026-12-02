# Git Orchestrator — Marka Kullanım Kılavuzu

## İsim

Görünen ad **Git Orchestrator**. Önerilen teknik biçimler `git-orchestrator` ve `gitOrchestrator`. Publisher veya Marketplace kimliği bu dosyayla rezerve edilmiş sayılmaz.

Kısa ürün açıklaması: **VS Code için çoklu repo yönetimi, gelişmiş Git işlemleri ve hata teşhisi.**

## Amblem

Merkezde bir, çevrede beş halka düğüm bulunur. Beş edge merkezden dış düğümlere uzanır. Yıldız benzeri siluet koordinasyonu ve Git bağlantı dilini çağrıştırır. Amblem gerçek bir commit DAG'ı değildir.

Üç SVG dosyası önceki görüşmede oluşturulan özgün baytlarıyla korunmuştur. Hepsi `viewBox="0 0 256 256"` alanına sahiptir. Maskeler düğümlerin içini şeffaf yapar; arka plan rengiyle doldurmaz. Renk dönüşümleri mevcut ayrı varyantlar üzerinden yapılır.

| Varyant | Renk | Kullanım |
| --- | --- | --- |
| Turuncu | `#F05032` | Ana ürün kimliği, tanıtım yüzeyleri, Marketplace PNG kaynağı |
| Siyah | `#161616` | Açık zemin ve tek renk baskı |
| Beyaz | `#FFFFFF` | Koyu zemin ve koyu editör temaları |

## Ölçek ve boşluk

Amblemi eşit oranda ölçekleyin. En-boy oranını bozmayın; düğüm sayısını veya edge açılarını yüzeye göre değiştirmeyin. Çevresinde en az 20/256 oranında, yani bir dış düğüm yarıçapı kadar açık alan bırakın. SVG'nin doğal boşluğu yüzey yerleşiminde dikkate alınmalıdır.

16, 20, 24, 32 ve 48 piksel görünümler `kucuk-boyut-onizleme.png` içinde yer alır. Bu dosya render önizlemesidir. Gerçek VS Code Activity Bar, farklı ekran ölçekleri ve yüksek kontrast teması üzerinde kabul testi yapılacaktır. Küçük boyutta halka boşlukları yetersiz kalırsa ana amblemi bozmadan ayrıca onaylanmış bir küçük ikon türevi tasarlanır.

## Dosyalar

- `git-orchestrator-orange.svg`, `git-orchestrator-black.svg`, `git-orchestrator-white.svg`: ana vektör kaynaklar.
- Her varyantın `-256.png` ve `-1024.png` dosyaları: şeffaf RGBA çıktılar.
- `logo-onizleme.png`: renk varyantlarını tanıtan görsel; amblemin yerine uygulama ikonu olarak kullanılmaz.

SVG, arayüz ve tasarım kaynaklarında kullanılır. VS Code Marketplace ana eklenti ikonu için PNG kullanılmalıdır; `package.json` içindeki ikon alanı SVG kabul etmez. İlgili belgeler: [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension), [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest).

## Yüzey kuralları

Beyaz varyantı açık zeminde kullanmayın. Logo içine metin, glow veya rastgele gradient eklemeyin. Arayüzün hata/başarı renklerini marka turuncusuyla ikame etmeyin; ürün durumları tema semantiğine ve metin etiketlerine sahip olmalıdır.

Ad ve amblem bu projeyi tanımlar; Git projesiyle resmî ortaklık veya marka tescili iddiası taşımaz. Ürünün yayıncı ve lisans bilgileri yayın hazırlığında belirlenir.
