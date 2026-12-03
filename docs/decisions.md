# Mimari ve yayın kararları

| Karar | Uygulama ve gerekçe | Yeniden değerlendirme koşulu |
| --- | --- | --- |
| Git yürütme | Workspace extension host, sistem Git’i ve ayrı argv ile `spawn` kullanır. Kısıtlı modda süreç başlamaz. Dahili VS Code Git adaptörü yalnız keşif ve olaylara katkı verir. | Gerekli bir Git özelliği veya host süreç modeli değişirse. |
| Repo ve worktree | Host ve doğrulanmış common-dir repo kimliğini, worktree Git dizini çalışma kopyasını belirler. Aynı common-dir için mutasyonlar sıralanır. Git’in kendi kilitleri geçerlidir. | Yeni bir ortak kaynak türü veya harici Git davranışı görülürse. |
| Arayüz | Activity Bar’daki mevcut görünüm kimliği tek bir WebviewView sunar. Depolar, commit grafiği ve değişiklikler bu görünümde, dosya farkları VS Code fark editöründe açılır. | VS Code görünüm API’si veya ürünün yerleşim tercihi değişirse. |
| Webview protokolü | React ve simge yazı tipi paket içinden yüklenir. İçerik güvenlik ilkesi kaynakları sınırlar. Host mesaj sürümünü, eylemi, hedefi, boyutu ve alanları doğrular. Kullanıcının seçtiği işlem süreli, tek kullanımlık ve hedefe bağlı bir planla çalışır. Host, yazmadan önce depo ve dosya durumunu yeniden doğrular. | Yeni mesaj türü veya ağ kullanan özellik eklenirse. |
| Geçmiş | Git OID’leri ve parent’larından SVG satırları üretilir. Bir sayfa 200 commit, cache üst sınırı 40 sayfadır. DOM görünür satırlar ve komşu satırlarla sınırlıdır. | Büyük DAG ölçümü bütçeyi aşarsa yerleşim ayrı bir worker’a taşınabilir. |
| Kısmi staging | Git’in ürettiği patch baytları ve SHA-256 özeti korunur. Seçilmeyen eklemeler çıkarılır, seçilmeyen silmeler bağlama dönüşür. Ters yönde diff kısmi unstage sağlar. | Yeni dosya türleri veya satır sonu dönüşümleri desteklendiğinde. |
| Rebase editörü | Git’in gerçek todo dosyası, oturuma özel loopback bağlantısı ve izinli Git dizini altında doğrulanır. Yardımcı extension host runtime’ını kullanır. Merge yapısal satırları korunur. Serbest shell düzenleme için repo terminali kullanılabilir. | Platforma özgü launcher veya ek todo biçimi destekleneceğinde. |
| Uzak gönderim | Kaynak ref/OID, hedef ref ve her push URL’si işlem başında sabitlenir. Normal push, lease ve silme ayrı niyetlerdir. Sunucu yanıtı kaybolduğunda aynı hedef okunur ve otomatik gönderim tekrarlanmaz. | Yeni transport, imza veya endpoint politikası eklenirse. |
| Yerel veri | Taslak ve düzen workspace’e bağlıdır. Journal sürümlüdür. Yedekler ayrı storage alanındadır. Teşhis dışa aktarımı izin listesine dayanır. Genel Git ve kullanıcı ortamı dışa aktarılmaz. | Yeni alan, saklama süresi veya depolama biçimi gerektiğinde. |
| Sürüm tabanı | Manifest ve tipler VS Code 1.96.0 tabanını kullanır. Git alt sınırı 2.43’tür. Kısmi klonlarda otomatik ağ erişimi kapalıdır. Derleme araçları npm kilit dosyasında sabittir. | Destek matrisinde yeni sürüm veya API yer aldığında. |
| Paket kimliği | `local-preview.git-orchestrator` GitHub Releases dağıtımında mevcut profilleri yükseltebilmek için korunan paket kimliğidir. Depodaki GPLv3 ve özgün amblemler korunur. Paket sahibinin Marketplace publisher kararı ayrıca alınır. | Bölüm 27 kabul kaydı kapanıp gerçek yayın kimliği belirlendiğinde. |

## Paketleme ve dağıtım

`npm ci && npm test && npm run package` doğrulanacak VSIX’i, SHA-256 dosyasını ve derleme kaydını üretir. Kayıt, kaynak HEAD’ini, çalışma ağacının değişiklik durumunu, paket girdilerinin özetini, araç sürümlerini ve arşiv dosyalarının özetlerini içerir.

GitHub Actions doğrulama iş akışı aynı VSIX’i minimum/kararlı VS Code üzerinde Linux, Windows ve macOS işlerine dağıtır. İş akışının repoda bulunması, uzak işlerin çalıştığına ilişkin kanıt oluşturmaz. Yayın iş akışı manuel tetiklenir. Sahip, Marketplace’te repository ve workflow için trusted publishing eşlemesini ve `marketplace` ortamındaki `MARKETPLACE_PUBLISHER` değerini tanımlar. İş akışı başarılı doğrulama çalışmasının commit’ini, incelenen paketin hash’ini ve publisher’ı eşleştirir. OIDC ile aynı VSIX’i gönderir. Yerel önizleme yayıncı kimliği bu adımı geçemez. [Microsoft yayın rehberi](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)

GitHub sürümleri **Publish GitHub release** iş akışıyla yayımlanır. Girdi olarak aynı `main` commit’indeki başarılı **Verify extension** çalışmasının numarasını alır. İş akışı doğrulanmış VSIX’i, SHA-256 dosyasını ve derleme kaydını taslağa yükler. GitHub’ın her dosya için kaydettiği özeti doğrulayınca sürümü kararlı olarak açar. [GitHub yayın iş akışı](../.github/workflows/github-release.yml)
