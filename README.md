<p align="center">
  <img src="media/icon.png" width="112" height="112" alt="Git Orchestrator turuncu amblemi">
</p>

# Git Orchestrator

Git Orchestrator, birden fazla Git deposuyla çalışanlar için bir VS Code eklentisidir. Aynı pencerede API ve web projelerini açtığınızda hangi depoda değişiklik olduğunu, hangi branch’in gönderilmeyi beklediğini ve Git’in hangi makinede çalıştığını görebilirsiniz. Bir dosyanın yalnız seçtiğiniz satırlarını commit’e alabilir, iki branch’i karşılaştırabilir ve toplu bir push’ın sonucunu her hedef için ayrı izleyebilirsiniz.

**0.16.0** · [GitHub sürümü](https://github.com/KES-KING/git-orchestrator/releases/latest) · VS Code 1.96+ · Git 2.43+ · Türkçe ve İngilizce arayüz

[Kurulum](#kurulum) · [İlk commit](#seçili-satırlarla-ilk-commit) · [Commit grafiği](#commit-grafiğini-okuma) · [Git iş akışları](#git-iş-akışları) · [Doğrulama](#doğrulama) · [English](#english)

## Kurulum

Git, çalışma klasörünüzün bulunduğu ortamda kurulu olmalıdır. Örneğin Remote SSH ile bağlanıyorsanız eklenti uzak makinedeki Git’i kullanır. Paketlenmiş eklenti için ayrıca Node.js kurmanız gerekmez.

**GitHub’dan kurulum.** VSIX’i indirin. VS Code’da **Extensions → … → Install from VSIX…** komutuyla dosyayı seçin. 0.12.0 ve öncesini kullananlar bu işlemi bir kez yapmalıdır. Sürüm sayfasında VSIX ile birlikte `SHA256SUMS` ve kaynak commit’ini içeren `build-record.json` bulunur. [VSIX’i indir](https://github.com/KES-KING/git-orchestrator/releases/latest/download/git-orchestrator.vsix) · [Sürüm notları ve dosyalar](https://github.com/KES-KING/git-orchestrator/releases/latest)

**Sonraki güncellemeler.** Eklenti güvenilen bir çalışma alanında GitHub’daki son kararlı sürümü günde bir denetler. Varsayılan `auto` ayarında paketin SHA-256 özeti, kimliği ve sürümü doğrulanır. VS Code kurulumu tamamladığında açık pencereyi ne zaman yeniden yükleyeceğinizi seçersiniz. `gitOrchestrator.githubUpdates` için `notify` kurulumdan önce sorar, `off` arka plan denetimini kapatır. Elle denetlemek için Komut Paleti’nden **Git Orchestrator: GitHub Güncellemelerini Denetle** komutunu kullanın. [Güncelleme ayarları](docs/user-guide.md#github-güncellemeleri)

**Kaynaktan kurulum.** GitHub CLI, Node.js 22.12+ ve npm bulunan bir makinede aşağıdaki komutlar depoyu indirir, VSIX’i üretir ve seçili VS Code profiline kurar.

```sh
gh repo clone KES-KING/git-orchestrator
cd git-orchestrator
npm ci
npm run package
code --install-extension artifacts/git-orchestrator.vsix
```

Bir Git klasörünü açın ve Activity Bar’daki **Git Orchestrator** simgesini seçin. **Depolar**, **Commit grafiği** ve **Değişiklikler** aynı kenar çubuğunda görünür. Kenar çubuğu en az 760 piksel genişliğindeyken üç bölüm yan yana görünür. Daha dar bir kenar çubuğunda bölümler aynı sırayla alt alta yerleşir. **Git Orchestrator: Git Orchestrator’u aç** komutu da bu görünüme odaklanır. Kısıtlı Mod’da Git işlemleri için çalışma alanına güven vermeniz gerekir.

![Geniş kenar çubuğunda depo zaman çizgisi, açık dal seçicisi, çok dallı commit grafiği ve dosya simgeli değişiklikler](docs/images/sidebar-wide.png)

**Depolar.** Bir depo satırına tıkladığınızda o çalışma kopyası seçilir ve ayrıntıları satırın altında açılır. GitHub depolarında sahibinin hesap adı ve türü (kullanıcı veya organizasyon) görünür. Yatay zaman çizgisinin uçları deponun oluşturulma tarihini ve son push tarihini gösterir. Yerel depolarda veya GitHub’a ulaşılamadığında çizgi, klonda görülebilen ilk ve son commit’i gösterir. Tarihin üzerine geldiğinizde tam saati okuyabilirsiniz.

Bir depoyu seçip **Depolar → … → Depoyu listeden kaldır** komutunu kullanabilirsiniz. Bu tercih çalışma alanına kaydedilir. Depo klasörü, Git geçmişi ve commit taslağı korunur. Aynı klasörü **Depo ekle** ile yeniden seçebilirsiniz.

## Seçili satırlarla ilk commit

1. **Depolar** listesinden çalışma kopyasını seçin. Depo satırında branch’i ve değişiklik sayısını görebilirsiniz.
2. **Hazırlanmamış değişiklikler** altında dosya adına tıklayıp VS Code’un fark editöründe değişikliği inceleyin. Dosyanın bağlam menüsündeki **Blok veya satır hazırla** ile istediğiniz kısmı seçin. Dosyanın tamamı için satırdaki **+**, listedeki tüm dosyalar için bölüm başlığındaki **+ Tüm değişiklikleri hazırla** kullanılabilir. **Ctrl+tık** (macOS’ta **⌘+tık**) tek tek dosya seçer. **Shift+tık** iki satır arasını seçer. Seçimin yanındaki **+** seçili dosyaları birlikte hazırlar.
3. **Hazırlananlar** listesinden commit’e girecek farkı kontrol edin. Aynı dosyanın diğer satırları hazırlanmamış listesinde kalabilir.
4. **Commit mesajı** alanına yazın veya kutudaki ışıltı simgesine basın. **Commit mesajı üret**, yalnızca hazırladığınız farktan düzenlenebilir bir başlık önerir. VS Code’da kullanılabilir bir dil modeli varsa onu kullanır. Model kapalıysa veya erişilemiyorsa hazırlanan dosya adları ve işlem türlerinden yerelde bir taslak üretir.
5. **Commit** veya **Ctrl+Enter** (macOS’ta **⌘+Enter**) hazırlanan dosyalardan commit oluşturur. Taslak her worktree için ayrı saklanır. Başka dosyalar kaldığında ana düğme **Commit** olarak kalır. Çalışma kopyası temiz ve gönderim hedefi belli olduğunda örneğin **Gönder (2)** görünür. Tıkladığınızda iki yerel commit uzak dala gönderilir.
6. **Değişiklikler → … → İşlemler** menüsünden sonucu okuyun. Push reddedilirse yerel commit korunur ve o hedefin gönderimini yeniden inceleyebilirsiniz.

İzlenen bir dosyayı yanlışlıkla sildiğinizde **D** işaretli satırdaki geri alma simgesini seçin. **Silinen dosyayı geri getir**, hazırlama alanındaki içeriği geri yazar. Silme işlemini de hazırladıysanız dosyayı son commit’ten geri getirir.

Push sürerken ana düğmede yukarı hareket eden ok ve **Gönderiliyor…** metni görünür. Hareketi azaltmak için VS Code’un **Workbench: Reduce Motion** ayarını etkinleştirebilirsiniz.

Dosya satırları VS Code’da seçtiğiniz **File Icon Theme** temasını kullanır. Örneğin Seti, TypeScript ve JSON dosyalarını kendi simgeleriyle gösterir. Tema değişince açık liste güncellenir. Dosya adının karşısındaki Git durum harfi, simgeden bağımsız olarak ekleme, düzenleme veya silmeyi belirtir. [VS Code dosya ikonu temaları](https://code.visualstudio.com/api/extension-guides/file-icon-theme)

## Commit grafiğini okuma

Grafiğin üstündeki **günlük commit takvimi**, seçili dalın geçmişindeki ilk commit’ten son commit’e kadar uzanır. Bir günlük geçmiş tek kare, en fazla yedi günlük geçmiş tek sıra olarak görünür. Daha uzun projelerde her sütun bir haftadır. Boş kareler o gün hiç commit atılmadığını gösterir. Bir karenin üzerine gelerek, tıklayarak veya klavyeyle gezinerek tam tarihi ve sayıyı okuyabilirsiniz.

Bir güne tıklayın veya odaktaki karede **Enter** tuşuna basın. Alttaki commit listesi o günkü değişiklikleri gösterir. Günün yanındaki **×** tarih filtresini kaldırır. Depo satırındaki **↑** ve **↓** sayılarını seçerek yerel dal ile takip ettiği dal arasındaki commit’leri yine bu grafikte inceleyebilirsiniz. Başlıktaki son fetch zamanı uzak bilginin güncelliğini gösterir.

![Örnek bir deponun ilk ve son commit tarihleri arasında günlere göre commit sayısı](docs/images/commit-calendar.png)

Grafik seçili dalın ortak atalarını, merge’lerini ve o dala birleşmiş commit’leri gösterir. İlgili dal ve etiket adları işaret ettikleri commit’in yanında görünür. Her satırda commit mesajı, yazar, zaman ve kısa SHA vardır. Bir commit seçtiğinizde grafiğin altında tam mesaj, kopyalanabilir SHA, yazar ve kaydeden kişinin zaman damgaları, ebeveynler ve değişen dosyalar açılır. Dosya seçimi yerleşik fark editörünü açar.

Dal seçicisinin hemen solundaki **Commit grafiğini yenile** düğmesi, terminalde yapılan bir commit sonrasında seçili deponun yerel geçmişini ve takvimini yeniden okur. Grafikteki filtre ve commit taslağı korunur. Uzak depodaki yeni commit’leri almak için **Getir (Fetch)** düğmesini kullanın.

Grafik başlığındaki etkin dal adına tıklayın. Aşağı açılan listeden geçmek istediğiniz dalı seçin. Uzak dalı seçerseniz, eklenti onu izleyen yerel dala geçer veya yeni bir takip dalı oluşturur. Örneğin `test` dalındaki bir commit henüz `main` ile birleşmediyse yalnızca `test` seçildiğinde görünür. **Grafik işlemleri → Tüm dalları göster** ile deponun tamamını inceleyebilirsiniz.

Dal listesinin altındaki **Yeni dal oluştur ve geç…**, mevcut commit’ten bir yerel dal açar. Bir dalı kaldırmak için o dalın satırındaki çöp kutusunu seçip dalın adını içeren iletişim kutusunda onay verin. Birleştirilmemiş commit’ler için **Yedekle ve sil** dalın ucunu bir kurtarma referansında saklar. Açık bir dalı silmek için önce o çalışma kopyasında başka bir dala geçin.

Merge seçildiğinde **Bu merge ile gelen commit’ler** listesi diğer ebeveynlerden erişilen, ilk ebeveynin geçmişinde bulunmayan commit’leri gösterir. **Ebeveynle karşılaştır** seçiminden sonra dosyaya tıklayarak her iki taraftan gelen farkı ayrı inceleyebilirsiniz. **Bu commit’i içeren dallar** bugün var olan referanslardan okunur. Uzun geçmişte **Daha fazla göster** sonraki 200 commit’i aynı grafiğe ekler.

Bir commit’e sağ tıklayın ve **Karşılaştırmak için seç** seçeneğini kullanın. İkinci commit’te **Seçilen commit ile karşılaştır** deyin. Grafiğin altında eski ve yeni SHA, değişen dosyalar ve satır toplamları görünür. Dosyayı seçmek iki commit’teki içeriğini açar. Klavyeyle commit menüsüne **Shift+F10** ile erişebilirsiniz.

## Birden fazla depoda aynı işi izleme

Ödeme ekranı için API deposunda `feat/payment`, web deposunda `feat/checkout` üzerinde çalıştığınızı düşünün. **Depolar → … → Yeni iş kaydet…** ile işe bir ad verin, depoları ve her birinde izleyeceğiniz dalı seçin. İş satırları o dalın açık olduğu çalışma kopyasındaki değişiklikleri ve uzak dalla arasındaki commit sayılarını gösterir. Dal adına tıklamak grafiği o dala daraltır. İş adından diğer bir işe veya **Tüm depolar** görünümüne geçebilirsiniz. Kaydedilen işler pencereyi yeniden açtığınızda da kullanılabilir.

GitHub deposunu genişlettiğinizde, etkin dalla eşleşen açık bir pull request varsa depo ayrıntılarına **PR #…** satırı eklenir. Bu satırı genişleterek başarısız, bekleyen ve tamamlanan kontrolleri adlarıyla görebilirsiniz. Fork’tan üst depoya gönderilen PR’lar da aranır. [Ayrıntılı kullanım](docs/user-guide.md)

## Git iş akışları

| Yapmak istediğiniz iş | Eklentide nasıl ilerlersiniz? |
| --- | --- |
| Birden fazla depoyu izlemek | **Depolar** bölümündeki aramada ada, yola veya gruba göre arayın. Sık kullandığınız depoları sabitleyin. Branch’in ileri/geri sayılarıyla birlikte son fetch zamanını da okuyabilirsiniz. |
| Bir değişikliğin nereden geldiğini bulmak | **Commit grafiği** filtresinde dosya yolu, ref, yazar, tarih veya mesajla filtreleyin. Bir merge commit’inde ebeveyni seçerek o taraftan gelen farkı inceleyin. |
| Etkin dalı eşitlemek | **Değişiklikler** başlığındaki **Fetch**, **Pull** ve **Push** simgelerini kullanın. Temiz bir depoda ana düğmedeki sayı gönderilecek commit sayısıdır. Özel bir gönderim hedefi seçmek için **Depo işlemi → Ağ** menüsünü kullanabilirsiniz. |
| Rebase sonrası güncellenmiş geçmişi göndermek | **Değişiklikler → … → Zorla gönder (force-with-lease)** seçeneğini kullanın. Git gönderimi başlangıçta okunan uzak commit’e bağlar. Bu sırada başka biri uzak dalı ilerletirse gönderim durur. |
| Birden fazla hedefe göndermek | Seçili depolar için toplu fetch veya push başlatın. Her depo kendi kaynak ve hedef ref’lerini gösterir. Bir hedef reddederse **Değişiklikler → … → İşlemler** üzerinden o deponun gönderimini yeniden inceleyin. |
| Branch geçmişini düzenlemek | **Etkileşimli rebase** ile Git’in oluşturduğu commit listesini açın. Commit’leri sıralayabilir, mesajı değiştirebilir, squash/fixup ile birleştirebilir veya drop ile çıkarabilirsiniz. Çatışma ve edit duraklarında devam, atlama ve iptal seçenekleri görünür. |
| Bir düzeltmeyi başka branch’e taşımak | Sıralı cherry-pick veya revert uygulayın. Merge commit için ana ebeveyni seçin. Yarım kalmış çalışmayı stash’e alırken index ve izlenmeyen dosyaların kapsama girip girmediğini belirleyin. |
| Paralel çalışma kopyalarını yönetmek | Worktree oluşturun, başka pencerede açın veya taşıyın. Submodule durumunda üst deponun kaydettiği gitlink ile alt deponun değişikliklerini inceleyin. LFS kullanılan projelerde nesne indirmek için ilgili hostta Git LFS kurulu olmalıdır. |

**Depo işlemi** menüsünde branch, tag ve upstream ayarlarını yönetebilir, fetch ve push adreslerini değiştirebilir ve pull stratejisini ff-only, merge veya rebase olarak seçebilirsiniz. [Ayrıntılı kullanıcı kılavuzu](docs/user-guide.md)

## Kurtarma ve gizlilik

- **İncelenen içerik değişirse** eklenti eski planı durdurur. Örneğin başka bir terminal index’i değiştirdiyse son durumu yenileyip işlemi tekrar inceleyebilirsiniz.
- **Depo ayrıntıları** açıldığında GitHub deposunun sahip ve tarih bilgileri GitHub API’sinden okunur. Özel depolarda gerektiğinde VS Code’daki GitHub hesabınızla giriş yapabilirsiniz. **Commit mesajı üret** seçildiğinde hazırlanan farkın boyut sınırı içindeki bölümü, VS Code’un erişim iznini yönettiği modele iletilir. [GitHub depo bilgileri](https://docs.github.com/en/rest/repos/repos#get-a-repository) · [VS Code dil modeli API’si](https://code.visualstudio.com/api/extension-guides/ai/language-model)
- **Reset, discard ve clean** işlemlerinde, işleme göre önceki commit ucu bir Git ref’inde, seçili dosyalar ve index kayıtları yerel yedekte saklanır. Gerekli yedek oluşturulamazsa işlem durur. **Depo işlemi** menüsünden yedeği geri yükleyebilir veya reflog’daki commit’ten kurtarma branch’i açabilirsiniz.
- **Teşhis raporu** yerelde hazırlanır. İşlem adımlarını ve hedef sonuçlarını önizleyip kaydedeceğiniz dosyayı siz seçersiniz. Eklenti telemetri toplamaz. Günlükte saklama sınırı 7 gün, 20 MiB ve 1.200 kayıttır. [Kurtarma, saklama ve sorun giderme](docs/user-guide.md)

## Ayarlar

VS Code ayarlarında `gitOrchestrator` aratın. Örneğin otomatik fetch’i yalnız `origin` için 15 dakikada bir açmak ve arayüzü Türkçe kullanmak için kullanıcı ayarlarınıza aşağıdaki değerleri ekleyebilirsiniz.

```json
{
  "gitOrchestrator.language": "tr",
  "gitOrchestrator.autoFetchMinutes": 15,
  "gitOrchestrator.autoFetchRemote": "origin"
}
```

Otomatik fetch varsayılan olarak kapalıdır. İç içe depoların kaç klasör derinliğine kadar aranacağını `gitOrchestrator.discoveryDepth`, hostta kullanılacak Git yürütücüsünü `gitOrchestrator.gitPath` belirler. [Ayarların varsayılan değerleri](docs/user-guide.md)

## Doğrulama

0.15.0 testleri seçili dalın grafiğini ve takvimini, dal oluşturmayı, onaylı silmeyi ve depo listesinin yeniden açılışta korunmasını kapsar. Toplu hazırlama 514 dosyayla sınandı. Dosya kurtarma testleri hazırlama alanındaki içeriği, hazırlanan silmeleri ve işlem sırasında yeniden oluşturulan dosyaları kapsar. GitHub doğrulaması testlerden geçen aynı VSIX’i Linux, Windows ve macOS üzerinde minimum ve kararlı VS Code sürümlerine kurar. Günlük sayımlar birden çok dalı, merge’leri, etiketleri, farklı saat dilimlerini ve geçmişi sonradan derinleştirilen klonları kapsıyor. Arayüz testleri tek günlük, haftalık, aylık ve çok yıllı geçmişlerde tarih sınırlarını, klavye erişimini ve dar kenar çubuğunu denetliyor. [Doğrulama kaydı](docs/verification.md) · [Platform testleri ve indirilebilir VSIX](https://github.com/KES-KING/git-orchestrator/actions/workflows/verify.yml?query=branch%3Amain)

Kaynaktan çalışırken `npm test` geçici Git depolarında işlevsel testleri, `npm run check` TypeScript denetimini çalıştırır. `npm run package` sonrasında `npm run test:host` ürettiğiniz VSIX’i ayrı bir VS Code profiline kurarak sınar. Geliştirme oturumu için repo klasörünü VS Code’da açıp **F5 → Git Orchestrator** seçin. [Mimari kararlar](docs/decisions.md) · [35 gereksinimin kod ve test karşılıkları](docs/traceability.md) · [İlk uygulama raporunun arşivi](https://github.com/KES-KING/git-orchestrator/blob/v0.13.0/Git-Orchestrator-Uygulama-Paketi-v1.0/git-orchestrator-uygulama-paketi/uygulama-raporu.md) · [Sürüm geçmişi](CHANGELOG.md)

## English

Git Orchestrator is a VS Code extension for working across multiple Git repositories. Pick a repository to see its host, worktree, branch and pending changes. Stage individual lines, trace a change through the commit graph, edit an interactive rebase, or review each remote’s result after a batch push.

The graph includes a daily commit calendar spanning the first through the last authored date on the selected branch. Shared ancestors and merged commits each count once. Choose **Graph actions → Show all branches** for the repository-wide calendar and graph. Hover, tap or use the arrow keys to read an exact daily count. Long histories scroll horizontally.

The Activity Bar opens a single responsive sidebar. Expand a repository to see its GitHub owner, account type, creation and last push, or its locally known commit dates. Refresh the selected repository’s local graph and calendar with the arrow beside the branch picker. Switch branches from the graph header to see that branch’s history. Create and check out a local branch from the same list, or use a local branch’s trash icon to confirm deletion. Unmerged work gets a recovery ref. Remove a selected repository via **Repository actions → Remove repository from list** and use **Add repository** to show it again. Changes uses the active VS Code file icon theme. Generate an editable commit subject from staged changes, then fetch, pull or push from the toolbar. Commit and push show their progress on the button. The interface respects reduced motion in VS Code and the operating system. The overflow menu includes force push with an explicit lease on the observed remote commit.

Stage all files from the Changes group header, select individual files with Ctrl/Cmd-click, or select a range with Shift-click. Restore a deleted file from its row. Commit acts immediately. Once every change has been committed, **Push (N)** shows how many commits are ready for the selected destination.

Download the VSIX from GitHub Releases. The extension checks for stable GitHub updates and verifies the digest, identity and version before installation. Explore a day or the incoming/outgoing commits in the graph, compare any two commits, save cross-repository branch tasks, or expand the active branch’s pull request checks. Install the VSIX through **Extensions → … → Install from VSIX…**, or build it with `npm ci` and `npm run package`. Open a trusted workspace and run **Git Orchestrator: Open Git Orchestrator** from the Command Palette. **Run Repository Action** opens the full operation menu. Git 2.43+ must be available on the workspace host. Set `gitOrchestrator.language` to `en`, `tr` or `auto`.

## Lisans

Git Orchestrator, GNU Genel Kamu Lisansı sürüm 3 kapsamında dağıtılır. Paketteki üçüncü taraf bileşenlerin lisansları ayrıca listelenmiştir. [GPL-3.0-only](LICENSE) · [Üçüncü taraf bildirimleri](THIRD_PARTY_NOTICES.md)
