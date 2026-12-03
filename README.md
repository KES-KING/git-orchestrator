<p align="center">
  <img src="media/icon.png" width="112" height="112" alt="Git Orchestrator turuncu amblemi">
</p>

# Git Orchestrator

Git Orchestrator, birden fazla Git deposuyla çalışanlar için bir VS Code eklentisidir. Aynı pencerede API ve web projelerini açtığınızda hangi depoda değişiklik olduğunu, hangi branch’in gönderilmeyi beklediğini ve Git’in hangi makinede çalıştığını görebilirsiniz. Bir dosyanın yalnız seçtiğiniz satırlarını commit’e alabilir, iki branch’i karşılaştırabilir ve toplu bir push’ın sonucunu her hedef için ayrı izleyebilirsiniz.

**0.9.0 önizleme** · VS Code 1.96+ · Git 2.43+ · Türkçe ve İngilizce arayüz

[Kurulum](#kurulum) · [İlk commit](#seçili-satırlarla-ilk-commit) · [Git iş akışları](#git-iş-akışları) · [Doğrulama](#doğrulama) · [English](#english)

## Kurulum

Git, çalışma klasörünüzün bulunduğu ortamda kurulu olmalıdır. Örneğin Remote SSH ile bağlanıyorsanız eklenti uzak makinedeki Git’i kullanır. Paketlenmiş eklenti için ayrıca Node.js kurmanız gerekmez.

**Hazır VSIX ile.** GitHub’a giriş yapıp `main` dalında paket üretmiş bir çalışmayı açın. Çalışma özetinin **Artifacts** bölümünden `git-orchestrator-vsix` arşivini indirin ve açın. VS Code’da **Extensions → … → Install from VSIX…** ile içindeki `git-orchestrator.vsix` dosyasını seçin. Linux’ta aynı dizinde `sha256sum -c SHA256SUMS` ile indirilen paketi kontrol edebilirsiniz. [GitHub Actions paketleri](https://github.com/KES-KING/git-orchestrator/actions/workflows/verify.yml?query=branch%3Amain)

**Kaynaktan kurulum.** GitHub CLI, Node.js 22.12+ ve npm bulunan bir makinede aşağıdaki komutlar depoyu indirir, VSIX’i üretir ve seçili VS Code profiline kurar.

```sh
gh repo clone KES-KING/git-orchestrator
cd git-orchestrator
npm ci
npm run package
code --install-extension artifacts/git-orchestrator.vsix
```

Bir Git klasörünü veya birden fazla proje içeren çalışma alanını açın. Activity Bar’daki **Git Orchestrator** simgesini seçin. Yönetim paneline Komut Paleti’ndeki **Git Orchestrator: Git Orchestrator’u aç** komutuyla da ulaşabilirsiniz. Kısıtlı Mod’da Git işlemleri için çalışma alanına güven vermeniz gerekir.

## Seçili satırlarla ilk commit

Aynı dosyada hem bir hata düzeltmesi hem de tamamlanmamış bir değişiklik olduğunu düşünün. Yalnız hata düzeltmesini göndermek için şu sırayı kullanabilirsiniz.

1. **Depolar** ekranında çalışacağınız depoyu seçin. Panelin üstünde host, depo ve branch adını kontrol edin.
2. **Değişiklikler → Hazırlanmamış** altında dosyayı açıp farkı inceleyin. **Blok veya satır hazırla** ile düzeltmeye ait satırları seçin ve planı onaylayın.
3. **Hazırlanmış** listesindeki dosyayı açıp commit’e girecek farkı kontrol edin. Aynı dosyanın kalan satırları **Hazırlanmamış** altında görünür.
4. Commit mesajını yazıp **Commit oluştur** düğmesine basın. Mesaj taslağı her worktree için ayrı saklanır. Göndermek istediğinizde kaynak branch, remote ve hedef branch’i inceleyin.
5. **İşlemler** ekranında commit ve gönderim sonuçlarını okuyun. Commit tamamlandıktan sonra push reddedilirse yerel commit korunur ve gönderimi yeniden inceleyebilirsiniz.

![Remote SSH ile açılmış VS Code penceresinde workspace deposu, main branch’i ve hazırlanmamış fixture.txt dosyası](docs/images/remote-ssh-changes.png)

*Kurulu önizlemenin gerçek bir Remote SSH test oturumu. Üst satır uzak hostu ve seçili branch’i, Değişiklikler ekranı ise dosyanın index durumunu gösterir.*

## Git iş akışları

| Yapmak istediğiniz iş | Eklentide nasıl ilerlersiniz? |
| --- | --- |
| Birden fazla depoyu izlemek | **Depolar** ekranında ada, yola veya gruba göre arayın. Sık kullandığınız depoları sabitleyin. Branch’in ileri/geri sayılarıyla birlikte son fetch zamanını da okuyabilirsiniz. |
| Bir değişikliğin nereden geldiğini bulmak | **Geçmiş** ekranında dosya yolu, ref, yazar, tarih veya mesajla filtreleyin. Bir merge commit’inde ebeveyni seçerek o taraftan gelen farkı inceleyin. |
| Birden fazla hedefe göndermek | Seçili depolar için toplu fetch veya push başlatın. Her depo kendi kaynak ve hedef ref’lerini gösterir. Bir hedef reddederse **İşlemler** üzerinden o deponun gönderimini yeniden inceleyin. |
| Branch geçmişini düzenlemek | **Etkileşimli rebase** ile Git’in oluşturduğu commit listesini açın. Commit’leri sıralayabilir, mesajı değiştirebilir, squash/fixup ile birleştirebilir veya drop ile çıkarabilirsiniz. Çatışma ve edit duraklarında devam, atlama ve iptal seçenekleri görünür. |
| Bir düzeltmeyi başka branch’e taşımak | Sıralı cherry-pick veya revert uygulayın. Merge commit için ana ebeveyni seçin. Yarım kalmış çalışmayı stash’e alırken index ve izlenmeyen dosyaların kapsama girip girmediğini belirleyin. |
| Paralel çalışma kopyalarını yönetmek | Worktree oluşturun, başka pencerede açın veya taşıyın. Submodule durumunda üst deponun kaydettiği gitlink ile alt deponun değişikliklerini inceleyin. LFS kullanılan projelerde nesne indirmek için ilgili hostta Git LFS kurulu olmalıdır. |

**Depo işlemi** menüsünde branch, tag ve upstream ayarlarını yönetebilir, fetch ve push adreslerini değiştirebilir ve pull stratejisini ff-only, merge veya rebase olarak seçebilirsiniz. [Ayrıntılı kullanıcı kılavuzu](docs/user-guide.md)

## Kurtarma ve gizlilik

- **İncelenen içerik değişirse** eklenti eski planı durdurur. Örneğin başka bir terminal index’i değiştirdiyse son durumu yenileyip işlemi tekrar inceleyebilirsiniz.
- **Reset, discard ve clean** işlemlerinde plan korunacak kapsamı gösterir. İşleme göre önceki commit ucu bir Git ref’inde, seçili dosyalar ve index kayıtları yerel yedekte saklanır. Gerekli yedek oluşturulamazsa işlem durur. **Depo işlemi** menüsünden yedeği geri yükleyebilir veya reflog’daki commit’ten kurtarma branch’i açabilirsiniz.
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

3 Aralık 2026 tarihli GitHub Actions çalışmasında aynı VSIX, **Linux, Windows ve macOS** üzerinde VS Code **1.96.0 ve 1.149.0** ile sınandı. Altı ortamda da 40 Git testi geçti. Eklenti temiz profile kuruldu, iki depo açıldı, depo terminalinin çalışma klasörü doğrulandı. Aynı profille yeniden açma, kaldırma ve bir önceki sürümü temsil eden test paketinden yükseltme de geçti. [Altı platform ve sürüm sonucunu inceleyin](https://github.com/KES-KING/git-orchestrator/actions/runs/47080041053) · [Güncel CI çalışmaları](https://github.com/KES-KING/git-orchestrator/actions/workflows/verify.yml)

Yerel Linux doğrulaması Git 2.43.0 tabanını da kapsar. Remote SSH ve Dev Containers oturumlarında bir dosyayı commit için hazırlama ve hazırlananlardan çıkarma, etkileşimli rebase ve bağlantı kesintisinden sonra durumun yeniden okunması denendi. WSL2 ve kullanıcıyla ekran okuyucu kabulü açık. [Doğrulama ve kabul kaydı](docs/verification.md)

Kaynaktan çalışırken `npm test` geçici Git depolarında işlevsel testleri, `npm run check` TypeScript denetimini çalıştırır. `npm run package` sonrasında `npm run test:host` ürettiğiniz VSIX’i ayrı bir VS Code profiline kurarak sınar. Geliştirme oturumu için repo klasörünü VS Code’da açıp **F5 → Git Orchestrator** seçin. [Mimari kararlar](docs/decisions.md) · [35 gereksinimin kod ve test karşılıkları](docs/traceability.md) · [Uygulama raporu](Git-Orchestrator-Uygulama-Paketi-v1.0/git-orchestrator-uygulama-paketi/uygulama-raporu.md) · [Sürüm geçmişi](CHANGELOG.md)

## English

Git Orchestrator is a VS Code extension for working across multiple Git repositories. Pick a repository to see its host, worktree, branch and pending changes. Stage individual lines, trace a change through the commit graph, edit an interactive rebase, or review each remote’s result after a batch push.

Install the preview VSIX through **Extensions → … → Install from VSIX…**, or build it with `npm ci` and `npm run package`. Open a trusted workspace and run **Git Orchestrator: Open Git Orchestrator** from the Command Palette. **Run Repository Action** opens the full operation menu. Git 2.43+ must be available on the workspace host. Set `gitOrchestrator.language` to `en`, `tr` or `auto`.

## Lisans

Git Orchestrator, GNU Genel Kamu Lisansı sürüm 3 kapsamında dağıtılır. Paketteki üçüncü taraf bileşenlerin lisansları ayrıca listelenmiştir. [GPL-3.0-only](LICENSE) · [Üçüncü taraf bildirimleri](THIRD_PARTY_NOTICES.md)
