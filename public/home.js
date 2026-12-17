"use strict";
/* Homepage language dropdown + legacy dashboard hash redirect.
   Old dashboard links pointed at /#live, /#knowledge, /#phone, /#setting, /#users
   and /#script. The homepage now lives at /, the dashboard at
   /dashboard — send those legacy hashes to the dashboard, tab intact.
   Language choice shares the dashboard's localStorage key so picking a
   language here (or there) applies in both places. */
(function () {
  var tab = location.hash.replace("#", "");
  if (["live", "knowledge", "phone", "billing", "setting", "users", "script"].indexOf(tab) !== -1) {
    try { localStorage.setItem("roamreadyTab", tab === "script" ? "knowledge" : tab === "users" ? "setting" : tab); } catch (e) {}
    location.replace("/dashboard");
    return;
  }

  var STORAGE_KEY = "roamreadyLang";

  var I18N = {
    en: {
      pageTitle: "RoamReady — Voice AI that answers from your company knowledge",
      metaDescription: "RoamReady is a real-time voice AI agent for phone calls. It answers from your uploaded documents and website, shows a live transcript, and forwards callers to a human when needed.",
      switchLanguage: "Switch language",
      openMenu: "Open menu",
      closeMenu: "Close menu",
      languageMenu: "Language",
      homeAria: "RoamReady home",
      mainNavAria: "Main navigation",
      exampleAria: "Example call transcript",
      footerAria: "Footer",
      navFeatures: "Features",
      navHow: "How it works",
      navTech: "Technology",
      navDemo: "Demo",
      navUseCases: "Use cases",
      navPricing: "Pricing",
      navFaq: "FAQ",
      heroCtaTry: "Try the workspace",
      heroCtaWatch: "Watch demo",
      heroTrust: "✓ Answers only from your documents  ✓ Human handoff  ✓ Live transcript",
      videoPlayLabel: "Watch the demo",
      techStrip: "Built on Twilio phone numbers · ElevenLabs voices · Cloudflare edge",
      useEyebrow: "Use cases",
      useTitle: "Made for businesses that live on the phone",
      use1t: "Clinics",
      use1q: "“Can I book an appointment tomorrow?”",
      use1p: "Answers from your services and hours, then forwards urgent calls to your team.",
      use2t: "Hotels",
      use2q: "“Is late check-out possible?”",
      use2p: "Answers guest questions from your policies, day and night.",
      use3t: "Restaurants",
      use3q: "“Do you have a table for six tonight?”",
      use3p: "Takes the details during the rush and hands off when staff are needed.",
      use4t: "Real estate",
      use4q: "“Is the apartment still available?”",
      use4p: "Answers from your listings and forwards serious buyers to an agent.",
      use5t: "E-commerce",
      use5q: "“Where is my order?”",
      use5p: "Answers delivery and returns questions from your store policies.",
      use6t: "Local services",
      use6q: "“How much is a repair visit?”",
      use6p: "Quotes from your price list and books the callback with your team.",
      priceEyebrow: "Pricing",
      priceTitle: "Simple credits, no surprises",
      priceCredits: "credits",
      pricePerMin: "18 credits per call minute",
      calcLabel: "Estimate your monthly call minutes",
      calcNote: "Credits are charged per started minute of inbound calls. Top up any amount from $5 to $500 in the workspace.",
      reviewEyebrow: "Customer reviews",
      reviewTitle: "What businesses say",
      reviewSampleBanner: "Sample reviews for layout preview — replace with real customer reviews",
      reviewSampleTag: "Sample review — replace with real customer reviews",
      review1: "“It answers after-hours calls from our own price list. We stopped missing weekend enquiries.”",
      review1Who: "Sample — Clinic owner",
      review2: "“The live transcript is the killer feature. I see every call and jump in when needed.”",
      review2Who: "Sample — Hotel manager",
      review3: "“Setup took one website URL. Romy only answers from our documents, then hands off.”",
      review3Who: "Sample — Restaurant owner",
      faqEyebrow: "FAQ",
      faqTitle: "Questions, answered",
      faq1q: "What if the agent does not know the answer?",
      faq1a: "It says so instead of guessing, and forwards the caller to your team with a short spoken summary.",
      faq2q: "Can callers ask for a human?",
      faq2a: "Yes — press 0 or simply ask for a person, and RoamReady forwards the call to your team.",
      faq3q: "Which languages and voices are supported?",
      faq3a: "Pick the agent language, greeting, tone and ElevenLabs voice in the workspace settings.",
      faq4q: "Do I need my own phone number?",
      faq4a: "You can find and buy a Twilio number inside RoamReady and choose which number receives calls.",
      faq5q: "How do credits work?",
      faq5a: "Inbound calls cost 18 credits per started minute. Buy a credit pack or top up a custom amount in Billing.",
      openDashboard: "Open dashboard",
      heroEyebrow: "Real-time voice AI for phone calls",
      heroTitle: "Your company knowledge, answering the phone.",
      heroLead: "RoamReady is a voice AI agent that answers customer calls from your own documents and website — not from guesses. Watch every conversation live, and hand callers to a human whenever they ask.",
      openLive: "Open the live dashboard",
      liveCall: "Live call",
      liveSub: "Transcript updates as people speak",
      liveTag: "LIVE",
      caller: "Caller",
      q1: "What are your opening hours on Sunday?",
      agentName: "Romy · RoamReady",
      a1: "We are open from 9 AM to 6 PM on Sundays. Would you like directions to our office?",
      q2: "Please connect me to a person.",
      handoff: "Forwarding to your team with a spoken summary…",
      featuresEyebrow: "What it does",
      featuresTitle: "Everything a small support line needs",
      f1t: "Answers from your documents",
      f1p: "Upload documents or crawl your website. The agent answers only from that knowledge — and says so when it does not know.",
      f2t: "Natural voice, your choice",
      f2p: "Pick the agent name, greeting, tone, language and ElevenLabs voice. Callers can interrupt mid-sentence.",
      f3t: "Human handoff built in",
      f3p: "Press 0 or ask for a person — the call forwards to your team with a spoken summary. Hours and voicemail included.",
      f4t: "Live transcript dashboard",
      f4p: "Follow each call live, with separate sessions per caller and masked phone numbers.",
      f5t: "Multi-user with Google sign-in",
      f5p: "Every Google account gets its own private knowledge workspace and call controls.",
      f6t: "Phone setup in one place",
      f6p: "Buy a Twilio number, set forwarding, hours, timezones, call limits and spam blocking in one place.",
      howEyebrow: "How it works",
      howTitle: "From documents to a ringing phone in three steps",
      s1t: "Teach it your business",
      s1p: "Upload documents or paste your website URL. RoamReady crawls only the important pages and builds an editable company summary.",
      s2t: "Shape the agent",
      s2p: "Name the agent, set the greeting, tone, language and voice — then test questions in the dashboard before any real call.",
      s3t: "Answer every call",
      s3p: "Customers dial your number and talk naturally. You watch the live transcript, and RoamReady forwards to a human when needed.",
      techEyebrow: "Technology",
      techTitle: "Real-time voice, grounded answers",
      techP: "Proven real-time infrastructure for natural calls, answers grounded in your knowledge, and a live dashboard for every conversation.",
      techChip1: "Real-time calls",
      techChip2: "Grounded in your knowledge",
      techChip3: "Live dashboard",
      ctaTitle: "Try the workspace today",
      ctaP: "Sign in with Google, add your company knowledge, and ask the agent a question.",
      footerDashboard: "Dashboard",
      privacy: "Privacy",
      about: "About",
      contact: "Contact",
      faq: "FAQ",
      terms: "Terms"
    },
    vi: {
      pageTitle: "RoamReady — AI giọng nói trả lời từ kiến thức doanh nghiệp của bạn",
      metaDescription: "RoamReady là trợ lý AI giọng nói thời gian thực cho cuộc gọi điện thoại. Nó trả lời từ tài liệu bạn tải lên và website của bạn, hiển thị bản ghi trực tiếp và chuyển người gọi cho nhân viên khi cần.",
      switchLanguage: "Đổi ngôn ngữ",
      openMenu: "Mở menu",
      closeMenu: "Đóng menu",
      languageMenu: "Ngôn ngữ",
      homeAria: "Trang chủ RoamReady",
      mainNavAria: "Điều hướng chính",
      exampleAria: "Ví dụ bản ghi cuộc gọi",
      footerAria: "Chân trang",
      navFeatures: "Tính năng",
      navHow: "Cách hoạt động",
      navTech: "Công nghệ",
      navDemo: "Demo",
      navUseCases: "Trường hợp dùng",
      navPricing: "Bảng giá",
      navFaq: "Hỏi đáp",
      heroCtaTry: "Dùng thử workspace",
      heroCtaWatch: "Xem demo",
      heroTrust: "✓ Chỉ trả lời từ tài liệu của bạn  ✓ Chuyển người thật  ✓ Bản ghi trực tiếp",
      videoPlayLabel: "Xem video demo",
      techStrip: "Xây trên số điện thoại Twilio · Giọng ElevenLabs · Cloudflare edge",
      useEyebrow: "Trường hợp dùng",
      useTitle: "Dành cho doanh nghiệp sống nhờ điện thoại",
      use1t: "Phòng khám",
      use1q: "“Ngày mai tôi đặt lịch khám được không?”",
      use1p: "Trả lời từ dịch vụ và giờ làm việc của bạn, chuyển cuộc gọi khẩn cho đội ngũ.",
      use2t: "Khách sạn",
      use2q: "“Trả phòng muộn có được không?”",
      use2p: "Trả lời câu hỏi của khách từ chính sách của bạn, cả ngày lẫn đêm.",
      use3t: "Nhà hàng",
      use3q: "“Tối nay còn bàn cho sáu người không?”",
      use3p: "Ghi lại thông tin giờ cao điểm và chuyển nhân viên khi cần.",
      use4t: "Bất động sản",
      use4q: "“Căn hộ đó còn trống không?”",
      use4p: "Trả lời từ danh sách của bạn và chuyển khách nghiêm túc cho môi giới.",
      use5t: "Thương mại điện tử",
      use5q: "“Đơn hàng của tôi đến đâu rồi?”",
      use5p: "Trả lời câu hỏi giao hàng và đổi trả từ chính sách cửa hàng.",
      use6t: "Dịch vụ địa phương",
      use6q: "“Một lần sửa chữa giá bao nhiêu?”",
      use6p: "Báo giá từ bảng giá của bạn và hẹn đội ngũ gọi lại.",
      priceEyebrow: "Bảng giá",
      priceTitle: "Credits đơn giản, không bất ngờ",
      priceCredits: "credits",
      pricePerMin: "18 credits mỗi phút gọi",
      calcLabel: "Ước lượng số phút gọi mỗi tháng",
      calcNote: "Credits tính theo mỗi phút gọi đến đã bắt đầu. Nạp tùy chọn từ $5 đến $500 trong workspace.",
      reviewEyebrow: "Đánh giá khách hàng",
      reviewTitle: "Doanh nghiệp nói gì",
      reviewSampleBanner: "Đánh giá mẫu để xem bố cục — thay bằng đánh giá khách hàng thật",
      reviewSampleTag: "Đánh giá mẫu — thay bằng đánh giá khách hàng thật",
      review1: "“Nó trả lời cuộc gọi ngoài giờ từ chính bảng giá của chúng tôi. Không còn lỡ khách cuối tuần.”",
      review1Who: "Mẫu — Chủ phòng khám",
      review2: "“Bản ghi trực tiếp là tính năng đỉnh nhất. Tôi thấy mọi cuộc gọi và nhảy vào khi cần.”",
      review2Who: "Mẫu — Quản lý khách sạn",
      review3: "“Cài đặt chỉ cần một URL website. Romy chỉ trả lời từ tài liệu của chúng tôi rồi chuyển người.”",
      review3Who: "Mẫu — Chủ nhà hàng",
      faqEyebrow: "Hỏi đáp",
      faqTitle: "Câu hỏi thường gặp",
      faq1q: "Nếu trợ lý không biết câu trả lời thì sao?",
      faq1a: "Nó nói rõ thay vì phỏng đoán, và chuyển người gọi cho đội của bạn kèm tóm tắt ngắn bằng giọng nói.",
      faq2q: "Người gọi có thể yêu cầu gặp nhân viên không?",
      faq2a: "Có — bấm phím 0 hoặc chỉ cần yêu cầu gặp người thật, RoamReady sẽ chuyển cuộc gọi cho đội của bạn.",
      faq3q: "Hỗ trợ ngôn ngữ và giọng nói nào?",
      faq3a: "Chọn ngôn ngữ, lời chào, giọng điệu và giọng ElevenLabs của trợ lý trong cài đặt workspace.",
      faq4q: "Tôi có cần số điện thoại riêng không?",
      faq4a: "Bạn có thể tìm và mua số Twilio ngay trong RoamReady và chọn số nhận cuộc gọi.",
      faq5q: "Credits hoạt động thế nào?",
      faq5a: "Cuộc gọi đến tốn 18 credits mỗi phút đã bắt đầu. Mua gói credits hoặc nạp tùy chọn trong mục Billing.",
      openDashboard: "Mở bảng điều khiển",
      heroEyebrow: "AI giọng nói thời gian thực cho cuộc gọi điện thoại",
      heroTitle: "Kiến thức doanh nghiệp của bạn, trả lời điện thoại.",
      heroLead: "RoamReady là trợ lý AI giọng nói trả lời cuộc gọi của khách hàng từ chính tài liệu và website của bạn — không phỏng đoán. Theo dõi mọi cuộc trò chuyện trực tiếp và chuyển người gọi cho nhân viên bất cứ khi nào họ yêu cầu.",
      openLive: "Mở bảng điều khiển trực tiếp",
      liveCall: "Cuộc gọi trực tiếp",
      liveSub: "Bản ghi cập nhật khi mọi người nói",
      liveTag: "TRỰC TIẾP",
      caller: "Người gọi",
      q1: "Chủ nhật bên bạn mở cửa lúc mấy giờ?",
      agentName: "Romy · RoamReady",
      a1: "Chủ nhật chúng tôi mở cửa từ 9 giờ sáng đến 6 giờ chiều. Bạn có muốn chỉ đường đến văn phòng không?",
      q2: "Vui lòng nối máy cho tôi với một nhân viên.",
      handoff: "Đang chuyển cho đội của bạn kèm tóm tắt bằng giọng nói…",
      featuresEyebrow: "Chức năng",
      featuresTitle: "Mọi thứ một đường dây hỗ trợ nhỏ cần",
      f1t: "Trả lời từ tài liệu của bạn",
      f1p: "Tải lên tài liệu sản phẩm và doanh nghiệp, hoặc quét các trang quan trọng trên website — dịch vụ, giá, liên hệ, điều khoản. Trợ lý chỉ trả lời từ kiến thức đó và sẽ nói rõ khi không biết.",
      f2t: "Giọng nói tự nhiên, do bạn chọn",
      f2p: "Chọn tên trợ lý, lời chào, giọng điệu trả lời, ngôn ngữ và giọng ElevenLabs. Người gọi có thể ngắt lời giữa câu, giống như trò chuyện thật.",
      f3t: "Tích hợp chuyển cho nhân viên",
      f3p: "Bấm phím 0, yêu cầu gặp nhân viên, hoặc hỏi điều ngoài tài liệu — RoamReady chuyển cuộc gọi cho đội của bạn kèm tóm tắt ngắn bằng giọng nói. Có cả giờ làm việc và hộp thư thoại.",
      f4t: "Bảng điều khiển bản ghi trực tiếp",
      f4p: "Theo dõi từng cuộc gọi khi đang diễn ra, với phiên riêng cho mỗi người gọi và số điện thoại được che. Nhiều người gọi có thể được xử lý cùng lúc, hoàn toàn tách biệt.",
      f5t: "Nhiều người dùng với đăng nhập Google",
      f5p: "Mỗi tài khoản Google có không gian kiến thức riêng tư. Quản trị viên quản lý kiến thức hệ thống dùng cho cuộc gọi thật, người dùng và điều khiển cuộc gọi.",
      f6t: "Thiết lập điện thoại tại một nơi",
      f6p: "Tìm và mua số Twilio, chọn số nhận cuộc gọi, đặt chuyển tiếp, giờ làm việc, múi giờ, giới hạn cuộc gọi, chặn thư rác và ngân sách phút hằng ngày.",
      howEyebrow: "Cách hoạt động",
      howTitle: "Từ tài liệu đến điện thoại đổ chuông trong ba bước",
      s1t: "Dạy nó về doanh nghiệp của bạn",
      s1p: "Tải tài liệu lên hoặc dán URL website. RoamReady chỉ quét các trang quan trọng và tạo bản tóm tắt doanh nghiệp có thể chỉnh sửa.",
      s2t: "Định hình trợ lý",
      s2p: "Đặt tên trợ lý, lời chào, giọng điệu, ngôn ngữ và giọng nói — rồi kiểm tra câu hỏi trong bảng điều khiển trước mọi cuộc gọi thật.",
      s3t: "Trả lời mọi cuộc gọi",
      s3p: "Khách hàng gọi số của bạn và trò chuyện tự nhiên. Bạn xem bản ghi trực tiếp, và RoamReady chuyển cho nhân viên khi cần.",
      techEyebrow: "Công nghệ",
      techTitle: "Giọng nói thời gian thực, câu trả lời có căn cứ",
      techP: "Hạ tầng thời gian thực đã được kiểm chứng cho cuộc gọi tự nhiên, câu trả lời dựa trên kiến thức của bạn và bảng điều khiển trực tiếp cho mọi cuộc trò chuyện.",
      techChip1: "Cuộc gọi thời gian thực",
      techChip2: "Dựa trên kiến thức của bạn",
      techChip3: "Bảng điều khiển trực tiếp",
      ctaTitle: "Dùng thử không gian làm việc hôm nay",
      ctaP: "Đăng nhập bằng Google, thêm kiến thức doanh nghiệp và hỏi trợ lý một câu.",
      footerDashboard: "Bảng điều khiển",
      privacy: "Quyền riêng tư",
      about: "Giới thiệu",
      contact: "Liên hệ",
      faq: "FAQ",
      terms: "Điều khoản"
    },
    ja: {
      pageTitle: "RoamReady — 会社の知識から答える音声AI",
      metaDescription: "RoamReadyは電話通話向けのリアルタイム音声AIエージェントです。アップロードした文書とウェブサイトから回答し、ライブ文字起こしを表示し、必要なときは担当者へ転送します。",
      switchLanguage: "言語を切り替える",
      openMenu: "メニューを開く",
      closeMenu: "メニューを閉じる",
      languageMenu: "言語",
      homeAria: "RoamReady ホーム",
      mainNavAria: "メインナビゲーション",
      exampleAria: "通話文字起こしの例",
      footerAria: "フッター",
      navFeatures: "機能",
      navHow: "仕組み",
      navTech: "技術",
      navDemo: "デモ",
      navUseCases: "活用例",
      navPricing: "料金",
      navFaq: "FAQ",
      heroCtaTry: "ワークスペースを試す",
      heroCtaWatch: "デモを見る",
      heroTrust: "✓ あなたの文書からのみ回答  ✓ 人への引き継ぎ  ✓ ライブ文字起こし",
      videoPlayLabel: "デモを見る",
      techStrip: "Twilioの電話番号 · ElevenLabsの音声 · Cloudflareエッジで構築",
      useEyebrow: "活用例",
      useTitle: "電話が命のビジネスのために",
      use1t: "クリニック",
      use1q: "「明日予約できますか？」",
      use1p: "サービスと営業時間から回答し、緊急の電話はチームへ転送します。",
      use2t: "ホテル",
      use2q: "「レイトチェックアウトはできますか？」",
      use2p: "ポリシーから昼夜を問わずゲストの質問に回答します。",
      use3t: "レストラン",
      use3q: "「今夜6名の席はありますか？」",
      use3p: "混雑時に詳細を受け付け、必要なときにスタッフへ引き継ぎます。",
      use4t: "不動産",
      use4q: "「そのアパートはまだ空いていますか？」",
      use4p: "物件情報から回答し、本気の買い手を担当者へ転送します。",
      use5t: "EC",
      use5q: "「私の注文はどこですか？」",
      use5p: "配送と返品の質問に店舗ポリシーから回答します。",
      use6t: "地域サービス",
      use6q: "「修理訪問はいくらですか？」",
      use6p: "料金表から見積もり、チームへの折り返しを予約します。",
      priceEyebrow: "料金",
      priceTitle: "シンプルなクレジット、驚きなし",
      priceCredits: "クレジット",
      pricePerMin: "通話1分あたり18クレジット",
      calcLabel: "月間の通話分数を見積もる",
      calcNote: "クレジットは着信通話の開始した分ごとに課金されます。ワークスペースで$5〜$500の任意額をチャージできます。",
      reviewEyebrow: "お客様の声",
      reviewTitle: "ビジネスの声",
      reviewSampleBanner: "レイアウト確認用のサンプルレビュー — 実際のお客様の声に置き換えてください",
      reviewSampleTag: "サンプルレビュー — 実際のお客様の声に置き換えてください",
      review1: "「営業時間外の電話に自社の料金表から回答します。週末の問い合わせを逃さなくなりました。」",
      review1Who: "サンプル — クリニック経営者",
      review2: "「ライブ文字起こしが最高です。すべての通話を見て必要なときに入れます。」",
      review2Who: "サンプル — ホテルマネージャー",
      review3: "「設定はWebサイトのURL1つだけ。Romyは文書からのみ回答して引き継ぎます。」",
      review3Who: "サンプル — レストラン経営者",
      faqEyebrow: "FAQ",
      faqTitle: "よくある質問",
      faq1q: "エージェントが答えを知らない場合は？",
      faq1a: "推測せずにその旨を伝え、短い音声要約付きでチームへ転送します。",
      faq2q: "人間を呼ぶことはできますか？",
      faq2a: "はい — 0を押すか担当者を希望すれば、チームへ転送します。",
      faq3q: "対応言語と音声は？",
      faq3a: "ワークスペース設定で言語、挨拶、トーン、ElevenLabsの音声を選べます。",
      faq4q: "自分の電話番号は必要ですか？",
      faq4a: "RoamReady内でTwilio番号を購入し、受信番号を選べます。",
      faq5q: "クレジットの仕組みは？",
      faq5a: "着信は開始した分ごとに18クレジットです。パック購入またはBillingで任意額をチャージできます。",
      openDashboard: "ダッシュボードを開く",
      heroEyebrow: "電話通話向けリアルタイム音声AI",
      heroTitle: "会社の知識が、電話に応答します。",
      heroLead: "RoamReadyは、自社の文書とウェブサイトをもとに顧客の電話に答える音声AIエージェントです。推測では答えません。すべての会話をライブで確認し、希望があればいつでも担当者へ引き継げます。",
      openLive: "ライブダッシュボードを開く",
      liveCall: "ライブ通話",
      liveSub: "話すそばから文字起こしが更新されます",
      liveTag: "ライブ",
      caller: "発信者",
      q1: "日曜日の営業時間は何時から何時までですか？",
      agentName: "Romy · RoamReady",
      a1: "日曜日は午前9時から午後6時まで営業しています。オフィスへの行き方をご案内しましょうか？",
      q2: "担当者につないでください。",
      handoff: "音声サマリー付きでチームへ転送しています…",
      featuresEyebrow: "できること",
      featuresTitle: "小さなサポート回線に必要なすべて",
      f1t: "文書から回答",
      f1p: "製品や会社の文書をアップロードするか、ウェブサイトの重要なページ（サービス、料金、連絡先、規約）をクロールします。エージェントはその知識からのみ答え、分からないときはそう伝えます。",
      f2t: "自然な音声を自由に選択",
      f2p: "エージェント名、挨拶、返答のトーン、言語、ElevenLabsの音声を選べます。発信者は実際の会話のように文の途中で割り込めます。",
      f3t: "担当者への引き継ぎを内蔵",
      f3p: "0を押す、担当者を希望する、文書にない質問をする——RoamReadyは短い音声サマリー付きでチームへ転送します。営業時間と留守番電話も含まれます。",
      f4t: "ライブ文字起こしダッシュボード",
      f4p: "発信者ごとに分離されたセッションとマスクされた電話番号で、通話をリアルタイムに追えます。多くの発信者を同時に、完全に分離して対応できます。",
      f5t: "Googleログインで複数ユーザー対応",
      f5p: "各Googleアカウントに専用のプライベート知識ワークスペースが用意されます。管理者は実際の電話で使うシステム知識、ユーザー、通話制御を管理します。",
      f6t: "電話設定を一か所で",
      f6p: "Twilio番号を探して購入し、着信番号を選び、転送、営業時間、タイムゾーン、通話上限、スパムブロック、1日の分数上限を設定できます。",
      howEyebrow: "仕組み",
      howTitle: "文書から電話が鳴るまで3ステップ",
      s1t: "ビジネスを教える",
      s1p: "文書をアップロードするかウェブサイトのURLを貼ります。RoamReadyは重要なページだけをクロールし、編集可能な会社サマリーを作成します。",
      s2t: "エージェントを整える",
      s2p: "エージェント名、挨拶、トーン、言語、音声を設定し、実際の通話前にダッシュボードで質問をテストします。",
      s3t: "すべての電話に応答",
      s3p: "顧客が番号にかけ、自然に話します。ライブ文字起こしを確認でき、必要なときはRoamReadyが担当者へ転送します。",
      techEyebrow: "技術",
      techTitle: "リアルタイム音声、根拠ある回答",
      techP: "自然な通話のための実績あるリアルタイム基盤、知識に基づく回答、そしてすべての会話をライブで確認できるダッシュボード。",
      techChip1: "リアルタイム通話",
      techChip2: "あなたの知識に基づく",
      techChip3: "ライブダッシュボード",
      ctaTitle: "今日ワークスペースを試す",
      ctaP: "Googleでログインし、会社の知識を追加して、エージェントに質問してみてください。",
      footerDashboard: "ダッシュボード",
      privacy: "プライバシー",
      about: "概要",
      contact: "お問い合わせ",
      faq: "FAQ",
      terms: "利用規約"
    },
    ko: {
      pageTitle: "RoamReady — 회사 지식으로 답하는 음성 AI",
      metaDescription: "RoamReady는 전화 통화를 위한 실시간 음성 AI 에이전트입니다. 업로드한 문서와 웹사이트에서 답하고, 실시간 대본을 보여주며, 필요할 때 담당자에게 연결합니다.",
      switchLanguage: "언어 전환",
      openMenu: "메뉴 열기",
      closeMenu: "메뉴 닫기",
      languageMenu: "언어",
      homeAria: "RoamReady 홈",
      mainNavAria: "주요 탐색",
      exampleAria: "통화 대본 예시",
      footerAria: "푸터",
      navFeatures: "기능",
      navHow: "작동 방식",
      navTech: "기술",
      navDemo: "데모",
      navUseCases: "활용 사례",
      navPricing: "요금",
      navFaq: "FAQ",
      heroCtaTry: "워크스페이스 체험",
      heroCtaWatch: "데모 보기",
      heroTrust: "✓ 문서에서만 답변  ✓ 사람에게 연결  ✓ 실시간 자막",
      videoPlayLabel: "데모 보기",
      techStrip: "Twilio 전화번호 · ElevenLabs 음성 · Cloudflare 엣지 기반",
      useEyebrow: "활용 사례",
      useTitle: "전화가 생명인 비즈니스를 위해",
      use1t: "클리닉",
      use1q: "“내일 예약할 수 있나요?”",
      use1p: "서비스와 영업시간으로 답변하고 긴급 전화는 팀으로 연결합니다.",
      use2t: "호텔",
      use2q: "“늦은 체크아웃이 가능한가요?”",
      use2p: "정책을 바탕으로 밤낮없이 고객 질문에 답변합니다.",
      use3t: "레스토랑",
      use3q: "“오늘 밤 6명 자리가 있나요?”",
      use3p: "혼잡할 때 내용을 받고 필요하면 직원에게 넘깁니다.",
      use4t: "부동산",
      use4q: "“그 아파트 아직 비어 있나요?”",
      use4p: "매물 정보로 답변하고 진지한 구매자를 담당자에게 연결합니다.",
      use5t: "이커머스",
      use5q: "“제 주문은 어디 있나요?”",
      use5p: "배송과 반품 질문에 매장 정책으로 답변합니다.",
      use6t: "지역 서비스",
      use6q: "“수리 방문 비용은 얼마인가요?”",
      use6p: "가격표로 견적을 내고 팀 콜백을 예약합니다.",
      priceEyebrow: "요금",
      priceTitle: "간단한 크레딧, 놀라움 없이",
      priceCredits: "크레딧",
      pricePerMin: "통화 1분당 18크레딧",
      calcLabel: "월 통화 시간 추정",
      calcNote: "크레딧은 수신 통화의 시작된 분마다 청구됩니다. 워크스페이스에서 $5~$500 원하는 금액을 충전하세요.",
      reviewEyebrow: "고객 후기",
      reviewTitle: "비즈니스의 목소리",
      reviewSampleBanner: "레이아웃 미리보기용 샘플 후기 — 실제 고객 후기로 교체하세요",
      reviewSampleTag: "샘플 후기 — 실제 고객 후기로 교체하세요",
      review1: "“영업시간 외 전화에 저희 가격표로 답변합니다. 주말 문의를 놓치지 않게 됐어요.”",
      review1Who: "샘플 — 클리닉 원장",
      review2: "“실시간 자막이 최고입니다. 모든 통화를 보고 필요할 때 개입합니다.”",
      review2Who: "샘플 — 호텔 매니저",
      review3: "“설정은 웹사이트 URL 하나면 됩니다. Romy는 문서에서만 답변하고 넘깁니다.”",
      review3Who: "샘플 — 레스토랑 사장",
      faqEyebrow: "FAQ",
      faqTitle: "자주 묻는 질문",
      faq1q: "에이전트가 답을 모르면 어떻게 되나요?",
      faq1a: "추측하지 않고 솔직히 말한 뒤 짧은 음성 요약과 함께 팀으로 연결합니다.",
      faq2q: "사람을 요청할 수 있나요?",
      faq2a: "네 — 0을 누르거나 담당자를 요청하면 팀으로 연결합니다.",
      faq3q: "지원 언어와 음성은?",
      faq3a: "워크스페이스 설정에서 언어, 인사말, 톤, ElevenLabs 음성을 선택하세요.",
      faq4q: "전화번호가 따로 필요한가요?",
      faq4a: "RoamReady 안에서 Twilio 번호를 구매하고 수신 번호를 선택할 수 있습니다.",
      faq5q: "크레딧은 어떻게 작동하나요?",
      faq5a: "수신 통화는 시작된 분마다 18크레딧입니다. 팩을 사거나 Billing에서 원하는 금액을 충전하세요.",
      openDashboard: "대시보드 열기",
      heroEyebrow: "전화 통화를 위한 실시간 음성 AI",
      heroTitle: "회사 지식이 전화를 받습니다.",
      heroLead: "RoamReady는 추측이 아닌, 귀사의 문서와 웹사이트를 바탕으로 고객 전화에 답하는 음성 AI 에이전트입니다. 모든 대화를 실시간으로 확인하고, 고객이 원할 때 언제든 담당자에게 넘길 수 있습니다.",
      openLive: "실시간 대시보드 열기",
      liveCall: "실시간 통화",
      liveSub: "말하는 대로 대본이 업데이트됩니다",
      liveTag: "실시간",
      caller: "발신자",
      q1: "일요일 영업시간은 어떻게 되나요?",
      agentName: "Romy · RoamReady",
      a1: "일요일에는 오전 9시부터 오후 6시까지 영업합니다. 사무실로 오는 길을 안내해 드릴까요?",
      q2: "담당자에게 연결해 주세요.",
      handoff: "음성 요약을 첨부해 팀으로 연결 중…",
      featuresEyebrow: "제공 기능",
      featuresTitle: "작은 지원 회선에 필요한 모든 것",
      f1t: "문서에서 답합니다",
      f1p: "제품 및 회사 문서를 업로드하거나 웹사이트의 중요한 페이지(서비스, 가격, 연락처, 약관)를 크롤링하세요. 에이전트는 그 지식에서만 답하고, 모를 때는 그렇다고 말합니다.",
      f2t: "자연스러운 음성, 직접 선택",
      f2p: "에이전트 이름, 인사말, 답변 어조, 언어, ElevenLabs 음성을 고르세요. 발신자는 실제 대화처럼 문장 중간에 끼어들 수 있습니다.",
      f3t: "담당자 연결 내장",
      f3p: "0번을 누르거나, 담당자를 요청하거나, 문서에 없는 질문을 하면 RoamReady가 짧은 음성 요약과 함께 팀으로 연결합니다. 영업시간과 음성사서함도 포함됩니다.",
      f4t: "실시간 대본 대시보드",
      f4p: "발신자별 분리된 세션과 가려진 전화번호로 각 통화를 실시간으로 따라가세요. 많은 발신자를 동시에, 완전히 분리해 처리할 수 있습니다.",
      f5t: "Google 로그인으로 다중 사용자",
      f5p: "모든 Google 계정에 전용 비공개 지식 워크스페이스가 제공됩니다. 관리자는 실제 전화에 쓰이는 시스템 지식, 사용자, 통화 제어를 관리합니다.",
      f6t: "전화 설정을 한곳에서",
      f6p: "Twilio 번호를 찾아 구매하고, 수신 번호를 선택하며, 착신 전환, 영업시간, 시간대, 통화 한도, 스팸 차단, 일일 분 예산을 설정하세요.",
      howEyebrow: "작동 방식",
      howTitle: "문서에서 전화벨까지 세 단계",
      s1t: "비즈니스 가르치기",
      s1p: "문서를 업로드하거나 웹사이트 URL을 붙여넣으세요. RoamReady는 중요한 페이지만 크롤링해 편집 가능한 회사 요약을 만듭니다.",
      s2t: "에이전트 다듬기",
      s2p: "에이전트 이름, 인사말, 어조, 언어, 음성을 설정한 뒤 실제 통화 전에 대시보드에서 질문을 테스트하세요.",
      s3t: "모든 전화 받기",
      s3p: "고객이 번호로 전화해 자연스럽게 대화합니다. 실시간 대본을 확인하고, 필요하면 RoamReady가 담당자에게 연결합니다.",
      techEyebrow: "기술",
      techTitle: "실시간 음성, 근거 있는 답변",
      techP: "자연스러운 통화를 위한 검증된 실시간 인프라, 지식에 근거한 답변, 모든 대화를 실시간으로 보는 대시보드.",
      techChip1: "실시간 통화",
      techChip2: "내 지식에 근거한 답변",
      techChip3: "실시간 대시보드",
      ctaTitle: "오늘 워크스페이스 체험하기",
      ctaP: "Google로 로그인하고, 회사 지식을 추가한 뒤 에이전트에게 질문해 보세요.",
      footerDashboard: "대시보드",
      privacy: "개인정보",
      about: "소개",
      contact: "문의",
      faq: "FAQ",
      terms: "이용약관"
    },
    zh: {
      pageTitle: "RoamReady — 根据公司知识作答的语音 AI",
      metaDescription: "RoamReady 是用于电话通话的实时语音 AI 助手。它根据您上传的文档和网站作答，显示实时转录，并在需要时将致电者转给人工。",
      switchLanguage: "切换语言",
      openMenu: "打开菜单",
      closeMenu: "关闭菜单",
      languageMenu: "语言",
      homeAria: "RoamReady 首页",
      mainNavAria: "主导航",
      exampleAria: "通话转录示例",
      footerAria: "页脚",
      navFeatures: "功能",
      navHow: "工作原理",
      navTech: "技术",
      navDemo: "演示",
      navUseCases: "应用场景",
      navPricing: "定价",
      navFaq: "常见问题",
      heroCtaTry: "试用工作区",
      heroCtaWatch: "观看演示",
      heroTrust: "✓ 只根据您的文档回答  ✓ 转接人工  ✓ 实时转录",
      videoPlayLabel: "观看演示",
      techStrip: "基于 Twilio 电话号码 · ElevenLabs 语音 · Cloudflare 边缘",
      useEyebrow: "应用场景",
      useTitle: "为靠电话做生意的企业而生",
      use1t: "诊所",
      use1q: "“明天可以预约吗？”",
      use1p: "根据您的服务和营业时间回答，并将紧急电话转给团队。",
      use2t: "酒店",
      use2q: "“可以延迟退房吗？”",
      use2p: "全天候根据您的政策回答客人问题。",
      use3t: "餐厅",
      use3q: "“今晚有六人桌吗？”",
      use3p: "高峰时记录信息，需要时转交员工。",
      use4t: "房地产",
      use4q: "“那套公寓还在吗？”",
      use4p: "根据房源回答，并将认真的买家转给经纪人。",
      use5t: "电商",
      use5q: "“我的订单到哪了？”",
      use5p: "根据店铺政策回答配送和退货问题。",
      use6t: "本地服务",
      use6q: "“上门维修多少钱？”",
      use6p: "根据价目表报价，并预约团队回电。",
      priceEyebrow: "定价",
      priceTitle: "积分简单明了，无意外",
      priceCredits: "积分",
      pricePerMin: "每分钟通话 18 积分",
      calcLabel: "估算每月通话分钟数",
      calcNote: "积分按来电已开始的分钟计费。可在工作区充值 $5 至 $500 的任意金额。",
      reviewEyebrow: "客户评价",
      reviewTitle: "企业怎么说",
      reviewSampleBanner: "布局预览示例评价 — 请替换为真实客户评价",
      reviewSampleTag: "示例评价 — 请替换为真实客户评价",
      review1: "“它根据我们自己的价目表回答非营业时间的电话。我们不再错过周末咨询。”",
      review1Who: "示例 — 诊所负责人",
      review2: "“实时转录是最棒的功能。我能看到每通电话，需要时介入。”",
      review2Who: "示例 — 酒店经理",
      review3: "“设置只需一个网站链接。Romy 只根据我们的文档回答，然后转接。”",
      review3Who: "示例 — 餐厅老板",
      faqEyebrow: "常见问题",
      faqTitle: "问题解答",
      faq1q: "如果智能体不知道答案怎么办？",
      faq1a: "它会如实说明而不是猜测，并附简短语音摘要转给您的团队。",
      faq2q: "来电者可以要求人工吗？",
      faq2a: "可以 — 按 0 或直接要求找人，RoamReady 会转给您的团队。",
      faq3q: "支持哪些语言和语音？",
      faq3a: "在工作区设置中选择语言、问候语、语气和 ElevenLabs 语音。",
      faq4q: "我需要自己的电话号码吗？",
      faq4a: "您可以在 RoamReady 内购买 Twilio 号码并选择接听号码。",
      faq5q: "积分如何计费？",
      faq5a: "来电每开始一分钟 18 积分。购买积分包或在 Billing 中自定义充值。",
      openDashboard: "打开控制台",
      heroEyebrow: "用于电话通话的实时语音 AI",
      heroTitle: "让公司知识来接电话。",
      heroLead: "RoamReady 是语音 AI 助手，根据您自己的文档和网站回答客户来电——而不是靠猜测。实时查看每一次对话，并在客户要求时随时转给人工。",
      openLive: "打开实时控制台",
      liveCall: "实时通话",
      liveSub: "转录随说话实时更新",
      liveTag: "实时",
      caller: "致电者",
      q1: "你们周日的营业时间是几点？",
      agentName: "Romy · RoamReady",
      a1: "我们周日上午 9 点到下午 6 点营业。需要我为您指引到办公室的路线吗？",
      q2: "请帮我转接人工。",
      handoff: "正在连同语音摘要转接给您的团队…",
      featuresEyebrow: "功能介绍",
      featuresTitle: "小型支持热线所需的一切",
      f1t: "根据您的文档作答",
      f1p: "上传产品和公司文档，或抓取网站的重要页面——服务、价格、联系方式、条款。助手仅根据这些知识作答，不知道时会明确说明。",
      f2t: "自然语音，由您选择",
      f2p: "选择助手名称、问候语、回复语气、语言和 ElevenLabs 语音。致电者可以像真实对话一样中途打断。",
      f3t: "内置人工转接",
      f3p: "按 0、要求转人工，或提出文档之外的问题——RoamReady 会附上简短语音摘要将通话转给您的团队。包含营业时间和语音信箱。",
      f4t: "实时转录控制台",
      f4p: "实时跟进每通电话，每位致电者有独立会话，电话号码已掩码。可以同时处理多位致电者，完全隔离。",
      f5t: "Google 登录多用户",
      f5p: "每个 Google 账号都有自己的私有知识工作区。管理员管理用于真实电话的系统知识、用户和通话控制。",
      f6t: "一处完成电话设置",
      f6p: "查找并购买 Twilio 号码，选择接听号码，设置转接、营业时间、时区、通话限额、垃圾拦截和每日分钟预算。",
      howEyebrow: "工作原理",
      howTitle: "三步从文档到电话响起",
      s1t: "让它了解您的业务",
      s1p: "上传文档或粘贴网站 URL。RoamReady 只抓取重要页面，并生成可编辑的公司摘要。",
      s2t: "塑造助手",
      s2p: "为助手命名，设置问候语、语气、语言和语音——然后在真实通话前在控制台测试问题。",
      s3t: "接听每一通电话",
      s3p: "客户拨打您的号码并自然交谈。您查看实时转录，需要时 RoamReady 转给人工。",
      techEyebrow: "技术",
      techTitle: "实时语音，有据可依的回答",
      techP: "久经验证的实时基础设施带来自然通话，回答基于您的知识，每次对话都有实时仪表板。",
      techChip1: "实时通话",
      techChip2: "基于您的知识",
      techChip3: "实时仪表板",
      ctaTitle: "今天就试用工作区",
      ctaP: "使用 Google 登录，添加公司知识，向助手提问。",
      footerDashboard: "控制台",
      privacy: "隐私",
      about: "关于",
      contact: "联系",
      faq: "FAQ",
      terms: "条款"
    },
    es: {
      pageTitle: "RoamReady — IA de voz que responde desde el conocimiento de tu empresa",
      metaDescription: "RoamReady es un agente de IA de voz en tiempo real para llamadas telefónicas. Responde desde tus documentos y tu sitio web, muestra una transcripción en vivo y transfiere a una persona cuando hace falta.",
      switchLanguage: "Cambiar idioma",
      openMenu: "Abrir menú",
      closeMenu: "Cerrar menú",
      languageMenu: "Idioma",
      homeAria: "Inicio de RoamReady",
      mainNavAria: "Navegación principal",
      exampleAria: "Ejemplo de transcripción de llamada",
      footerAria: "Pie de página",
      navFeatures: "Funciones",
      navHow: "Cómo funciona",
      navTech: "Tecnología",
      navDemo: "Demo",
      navUseCases: "Casos de uso",
      navPricing: "Precios",
      navFaq: "FAQ",
      heroCtaTry: "Probar el espacio",
      heroCtaWatch: "Ver la demo",
      heroTrust: "✓ Responde solo desde tus documentos  ✓ Derivación a una persona  ✓ Transcripción en vivo",
      videoPlayLabel: "Ver la demo",
      techStrip: "Con números Twilio · Voces ElevenLabs · Edge de Cloudflare",
      useEyebrow: "Casos de uso",
      useTitle: "Para negocios que viven del teléfono",
      use1t: "Clínicas",
      use1q: "“¿Puedo reservar para mañana?”",
      use1p: "Responde desde tus servicios y horarios, y deriva las llamadas urgentes a tu equipo.",
      use2t: "Hoteles",
      use2q: "“¿Es posible el check-out tardío?”",
      use2p: "Responde a los huéspedes desde tus políticas, día y noche.",
      use3t: "Restaurantes",
      use3q: "“¿Tienen mesa para seis esta noche?”",
      use3p: "Toma los datos en hora pico y deriva cuando hace falta personal.",
      use4t: "Inmobiliarias",
      use4q: "“¿Sigue disponible el apartamento?”",
      use4p: "Responde desde tus anuncios y deriva a los compradores serios a un agente.",
      use5t: "E-commerce",
      use5q: "“¿Dónde está mi pedido?”",
      use5p: "Responde sobre envíos y devoluciones desde las políticas de tu tienda.",
      use6t: "Servicios locales",
      use6q: "“¿Cuánto cuesta una visita de reparación?”",
      use6p: "Cotiza desde tu lista de precios y agenda la devolución de llamada.",
      priceEyebrow: "Precios",
      priceTitle: "Créditos simples, sin sorpresas",
      priceCredits: "créditos",
      pricePerMin: "18 créditos por minuto de llamada",
      calcLabel: "Estima tus minutos mensuales",
      calcNote: "Los créditos se cobran por minuto iniciado de llamadas entrantes. Recarga de $5 a $500 en el espacio de trabajo.",
      reviewEyebrow: "Reseñas",
      reviewTitle: "Lo que dicen los negocios",
      reviewSampleBanner: "Reseñas de ejemplo para la vista previa — reemplázalas por reseñas reales",
      reviewSampleTag: "Reseña de ejemplo — reemplázala por reseñas reales",
      review1: "“Responde llamadas fuera de horario desde nuestra lista de precios. Dejamos de perder consultas de fin de semana.”",
      review1Who: "Ejemplo — Dueña de clínica",
      review2: "“La transcripción en vivo es lo mejor. Veo cada llamada e intervengo cuando hace falta.”",
      review2Who: "Ejemplo — Gerente de hotel",
      review3: "“La configuración fue una sola URL. Romy solo responde desde nuestros documentos y deriva.”",
      review3Who: "Ejemplo — Dueño de restaurante",
      faqEyebrow: "FAQ",
      faqTitle: "Preguntas frecuentes",
      faq1q: "¿Y si el agente no sabe la respuesta?",
      faq1a: "Lo dice en vez de adivinar y deriva al cliente a tu equipo con un resumen hablado.",
      faq2q: "¿Pueden pedir una persona?",
      faq2a: "Sí: pulsa 0 o pide una persona y RoamReady deriva la llamada a tu equipo.",
      faq3q: "¿Qué idiomas y voces admite?",
      faq3a: "Elige idioma, saludo, tono y voz ElevenLabs en los ajustes del espacio.",
      faq4q: "¿Necesito mi propio número?",
      faq4a: "Puedes comprar un número Twilio dentro de RoamReady y elegir cuál recibe llamadas.",
      faq5q: "¿Cómo funcionan los créditos?",
      faq5a: "Las llamadas entrantes cuestan 18 créditos por minuto iniciado. Compra un paquete o recarga en Billing.",
      openDashboard: "Abrir panel",
      heroEyebrow: "IA de voz en tiempo real para llamadas",
      heroTitle: "El conocimiento de tu empresa, atendiendo el teléfono.",
      heroLead: "RoamReady es un agente de IA de voz que responde las llamadas de tus clientes desde tus propios documentos y sitio web, sin adivinar. Mira cada conversación en vivo y pasa la llamada a una persona cuando lo pidan.",
      openLive: "Abrir el panel en vivo",
      liveCall: "Llamada en vivo",
      liveSub: "La transcripción se actualiza mientras hablan",
      liveTag: "EN VIVO",
      caller: "Persona que llama",
      q1: "¿Cuál es su horario los domingos?",
      agentName: "Romy · RoamReady",
      a1: "Abrimos de 9:00 a 18:00 los domingos. ¿Quiere indicaciones para llegar a nuestra oficina?",
      q2: "Por favor, páseme con una persona.",
      handoff: "Transfiriendo a tu equipo con un resumen hablado…",
      featuresEyebrow: "Qué hace",
      featuresTitle: "Todo lo que necesita una línea de soporte pequeña",
      f1t: "Responde desde tus documentos",
      f1p: "Sube documentos de producto y empresa, o rastrea las páginas importantes de tu sitio web: servicios, precios, contacto, términos. El agente responde solo desde ese conocimiento y lo dice cuando no sabe.",
      f2t: "Voz natural, a tu elección",
      f2p: "Elige el nombre del agente, el saludo, el tono de respuesta, el idioma y la voz de ElevenLabs. Quien llama puede interrumpir a mitad de frase, como en una conversación real.",
      f3t: "Transferencia a una persona integrada",
      f3p: "Pulsa 0, pide hablar con una persona o haz una pregunta fuera de los documentos: RoamReady transfiere la llamada a tu equipo con un breve resumen hablado. Incluye horario comercial y buzón de voz.",
      f4t: "Panel con transcripción en vivo",
      f4p: "Sigue cada llamada mientras ocurre, con sesiones separadas por persona y números enmascarados. Se puede atender a muchas personas a la vez, totalmente aisladas.",
      f5t: "Multiusuario con inicio de sesión de Google",
      f5p: "Cada cuenta de Google tiene su propio espacio de conocimiento privado. Los administradores gestionan el conocimiento del sistema usado en llamadas reales, los usuarios y los controles de llamada.",
      f6t: "Configuración telefónica en un solo lugar",
      f6p: "Busca y compra un número de Twilio, elige qué número recibe llamadas y configura desvío, horarios, zonas horarias, límites de llamada, bloqueo de spam y presupuesto diario de minutos.",
      howEyebrow: "Cómo funciona",
      howTitle: "De los documentos a un teléfono que suena en tres pasos",
      s1t: "Enséñale tu negocio",
      s1p: "Sube documentos o pega la URL de tu sitio web. RoamReady rastrea solo las páginas importantes y crea un resumen editable de la empresa.",
      s2t: "Dale forma al agente",
      s2p: "Ponle nombre al agente, define saludo, tono, idioma y voz, y prueba preguntas en el panel antes de cualquier llamada real.",
      s3t: "Responde cada llamada",
      s3p: "Los clientes marcan tu número y hablan con naturalidad. Tú ves la transcripción en vivo y RoamReady transfiere a una persona cuando hace falta.",
      techEyebrow: "Tecnología",
      techTitle: "Voz en tiempo real, respuestas con fundamento",
      techP: "Infraestructura en tiempo real probada para llamadas naturales, respuestas basadas en tu conocimiento y un panel en vivo para cada conversación.",
      techChip1: "Llamadas en tiempo real",
      techChip2: "Basado en tu conocimiento",
      techChip3: "Panel en vivo",
      ctaTitle: "Prueba el espacio de trabajo hoy",
      ctaP: "Inicia sesión con Google, añade el conocimiento de tu empresa y haz una pregunta al agente.",
      footerDashboard: "Panel",
      privacy: "Privacidad",
      about: "Acerca de",
      contact: "Contacto",
      faq: "FAQ",
      terms: "Términos"
    },
    fr: {
      pageTitle: "RoamReady — IA vocale qui répond à partir des connaissances de votre entreprise",
      metaDescription: "RoamReady est un agent IA vocal en temps réel pour les appels téléphoniques. Il répond à partir de vos documents et de votre site web, affiche une transcription en direct et transfère l'appel à une personne si besoin.",
      switchLanguage: "Changer de langue",
      openMenu: "Ouvrir le menu",
      closeMenu: "Fermer le menu",
      languageMenu: "Langue",
      homeAria: "Accueil RoamReady",
      mainNavAria: "Navigation principale",
      exampleAria: "Exemple de transcription d'appel",
      footerAria: "Pied de page",
      navFeatures: "Fonctionnalités",
      navHow: "Comment ça marche",
      navTech: "Technologie",
      navDemo: "Démo",
      navUseCases: "Cas d'usage",
      navPricing: "Tarifs",
      navFaq: "FAQ",
      heroCtaTry: "Essayer l'espace",
      heroCtaWatch: "Voir la démo",
      heroTrust: "✓ Répond uniquement depuis vos documents  ✓ Transfert à un humain  ✓ Transcription en direct",
      videoPlayLabel: "Voir la démo",
      techStrip: "Numéros Twilio · Voix ElevenLabs · Edge Cloudflare",
      useEyebrow: "Cas d'usage",
      useTitle: "Pour les entreprises qui vivent au téléphone",
      use1t: "Cliniques",
      use1q: "« Puis-je réserver pour demain ? »",
      use1p: "Répond depuis vos services et horaires, transfère les urgences à votre équipe.",
      use2t: "Hôtels",
      use2q: "« Le départ tardif est-il possible ? »",
      use2p: "Répond aux clients depuis vos politiques, jour et nuit.",
      use3t: "Restaurants",
      use3q: "« Avez-vous une table pour six ce soir ? »",
      use3p: "Prend les détails aux heures de pointe et transfère au personnel si besoin.",
      use4t: "Immobilier",
      use4q: "« L'appartement est-il encore disponible ? »",
      use4p: "Répond depuis vos annonces et transfère les acheteurs sérieux à un agent.",
      use5t: "E-commerce",
      use5q: "« Où est ma commande ? »",
      use5p: "Répond sur la livraison et les retours depuis vos politiques.",
      use6t: "Services locaux",
      use6q: "« Combien coûte une visite de réparation ? »",
      use6p: "Devis depuis votre grille tarifaire et rappel programmé avec votre équipe.",
      priceEyebrow: "Tarifs",
      priceTitle: "Des crédits simples, sans surprises",
      priceCredits: "crédits",
      pricePerMin: "18 crédits par minute d'appel",
      calcLabel: "Estimez vos minutes mensuelles",
      calcNote: "Les crédits sont facturés par minute entamée d'appel entrant. Rechargez de 5 $ à 500 $ dans l'espace de travail.",
      reviewEyebrow: "Avis clients",
      reviewTitle: "Ce que disent les entreprises",
      reviewSampleBanner: "Avis d'exemple pour l'aperçu — remplacez-les par de vrais avis clients",
      reviewSampleTag: "Avis d'exemple — remplacez-le par de vrais avis clients",
      review1: "« Il répond aux appels hors horaires depuis notre grille tarifaire. Nous ne manquons plus les demandes du week-end. »",
      review1Who: "Exemple — Directrice de clinique",
      review2: "« La transcription en direct est géniale. Je vois chaque appel et j'interviens au besoin. »",
      review2Who: "Exemple — Directeur d'hôtel",
      review3: "« Configuration avec une seule URL. Romy répond uniquement depuis nos documents, puis transfère. »",
      review3Who: "Exemple — Propriétaire de restaurant",
      faqEyebrow: "FAQ",
      faqTitle: "Questions fréquentes",
      faq1q: "Et si l'agent ne connaît pas la réponse ?",
      faq1a: "Il le dit au lieu de deviner et transfère l'appelant à votre équipe avec un résumé parlé.",
      faq2q: "Peut-on demander un humain ?",
      faq2a: "Oui : appuyez sur 0 ou demandez une personne, RoamReady transfère à votre équipe.",
      faq3q: "Quelles langues et voix sont prises en charge ?",
      faq3a: "Choisissez la langue, l'accueil, le ton et la voix ElevenLabs dans les réglages.",
      faq4q: "Ai-je besoin de mon propre numéro ?",
      faq4a: "Achetez un numéro Twilio dans RoamReady et choisissez celui qui reçoit les appels.",
      faq5q: "Comment fonctionnent les crédits ?",
      faq5a: "Les appels entrants coûtent 18 crédits par minute entamée. Achetez un pack ou rechargez dans Billing.",
      openDashboard: "Ouvrir le tableau de bord",
      heroEyebrow: "IA vocale en temps réel pour les appels",
      heroTitle: "Les connaissances de votre entreprise répondent au téléphone.",
      heroLead: "RoamReady est un agent IA vocal qui répond aux appels de vos clients à partir de vos propres documents et de votre site web — sans deviner. Suivez chaque conversation en direct et transférez l'appel à une personne dès qu'on le demande.",
      openLive: "Ouvrir le tableau de bord en direct",
      liveCall: "Appel en direct",
      liveSub: "La transcription se met à jour pendant la conversation",
      liveTag: "EN DIRECT",
      caller: "Appelant",
      q1: "Quels sont vos horaires d'ouverture le dimanche ?",
      agentName: "Romy · RoamReady",
      a1: "Nous sommes ouverts de 9 h à 18 h le dimanche. Souhaitez-vous l'itinéraire jusqu'à nos bureaux ?",
      q2: "Pouvez-vous me passer une personne, s'il vous plaît ?",
      handoff: "Transfert à votre équipe avec un résumé vocal…",
      featuresEyebrow: "Ce qu'il fait",
      featuresTitle: "Tout ce qu'il faut à une petite ligne d'assistance",
      f1t: "Répond à partir de vos documents",
      f1p: "Téléversez des documents produit et entreprise, ou explorez les pages importantes de votre site — services, tarifs, contact, conditions. L'agent répond uniquement à partir de ces connaissances et le dit quand il ne sait pas.",
      f2t: "Voix naturelle, à votre choix",
      f2p: "Choisissez le nom de l'agent, l'accueil, le ton des réponses, la langue et la voix ElevenLabs. L'appelant peut interrompre en pleine phrase, comme dans une vraie conversation.",
      f3t: "Transfert humain intégré",
      f3p: "Appuyez sur 0, demandez une personne ou posez une question hors des documents : RoamReady transfère l'appel à votre équipe avec un court résumé vocal. Horaires d'ouverture et messagerie vocale inclus.",
      f4t: "Tableau de bord de transcription en direct",
      f4p: "Suivez chaque appel en temps réel, avec des sessions séparées par appelant et des numéros masqués. De nombreux appelants peuvent être traités en même temps, en totale isolation.",
      f5t: "Multi-utilisateur avec connexion Google",
      f5p: "Chaque compte Google dispose de son propre espace de connaissances privé. Les administrateurs gèrent les connaissances système utilisées lors des appels réels, les utilisateurs et les contrôles d'appel.",
      f6t: "Configuration téléphonique en un seul endroit",
      f6p: "Trouvez et achetez un numéro Twilio, choisissez le numéro qui reçoit les appels, définissez transfert, horaires, fuseaux horaires, limites d'appel, blocage des spams et budget quotidien en minutes.",
      howEyebrow: "Comment ça marche",
      howTitle: "Des documents à un téléphone qui sonne en trois étapes",
      s1t: "Apprenez-lui votre activité",
      s1p: "Téléversez des documents ou collez l'URL de votre site. RoamReady n'explore que les pages importantes et crée un résumé d'entreprise modifiable.",
      s2t: "Façonnez l'agent",
      s2p: "Nommez l'agent, définissez l'accueil, le ton, la langue et la voix, puis testez des questions dans le tableau de bord avant tout appel réel.",
      s3t: "Répondez à chaque appel",
      s3p: "Les clients composent votre numéro et parlent naturellement. Vous suivez la transcription en direct, et RoamReady transfère à une personne si besoin.",
      techEyebrow: "Technologie",
      techTitle: "Voix en temps réel, réponses fondées",
      techP: "Une infrastructure temps réel éprouvée pour des appels naturels, des réponses fondées sur vos connaissances et un tableau de bord en direct pour chaque conversation.",
      techChip1: "Appels en temps réel",
      techChip2: "Fondé sur vos connaissances",
      techChip3: "Tableau de bord en direct",
      ctaTitle: "Essayez l'espace de travail aujourd'hui",
      ctaP: "Connectez-vous avec Google, ajoutez les connaissances de votre entreprise et posez une question à l'agent.",
      footerDashboard: "Tableau de bord",
      privacy: "Confidentialité",
      about: "À propos",
      contact: "Contact",
      faq: "FAQ",
      terms: "Conditions"
    },
    de: {
      pageTitle: "RoamReady — Sprach-KI, die aus Ihrem Unternehmenswissen antwortet",
      metaDescription: "RoamReady ist ein Echtzeit-Sprach-KI-Agent für Telefonanrufe. Er antwortet aus Ihren hochgeladenen Dokumenten und Ihrer Website, zeigt ein Live-Transkript und leitet Anrufer bei Bedarf an einen Menschen weiter.",
      switchLanguage: "Sprache wechseln",
      openMenu: "Menü öffnen",
      closeMenu: "Menü schließen",
      languageMenu: "Sprache",
      homeAria: "RoamReady Startseite",
      mainNavAria: "Hauptnavigation",
      exampleAria: "Beispiel für ein Anruftranskript",
      footerAria: "Fußzeile",
      navFeatures: "Funktionen",
      navHow: "So funktioniert es",
      navTech: "Technologie",
      navDemo: "Demo",
      navUseCases: "Anwendungsfälle",
      navPricing: "Preise",
      navFaq: "FAQ",
      heroCtaTry: "Workspace testen",
      heroCtaWatch: "Demo ansehen",
      heroTrust: "✓ Antwortet nur aus Ihren Dokumenten  ✓ Übergabe an Menschen  ✓ Live-Transkript",
      videoPlayLabel: "Demo ansehen",
      techStrip: "Twilio-Nummern · ElevenLabs-Stimmen · Cloudflare Edge",
      useEyebrow: "Anwendungsfälle",
      useTitle: "Für Unternehmen, die am Telefon leben",
      use1t: "Kliniken",
      use1q: "„Kann ich für morgen buchen?“",
      use1p: "Antwortet aus Ihren Leistungen und Zeiten und leitet Dringendes ans Team weiter.",
      use2t: "Hotels",
      use2q: "„Ist ein später Check-out möglich?“",
      use2p: "Beantwortet Gästefragen aus Ihren Richtlinien, Tag und Nacht.",
      use3t: "Restaurants",
      use3q: "„Haben Sie heute Abend einen Tisch für sechs?“",
      use3p: "Nimmt Details im Trubel auf und übergibt bei Bedarf ans Personal.",
      use4t: "Immobilien",
      use4q: "„Ist die Wohnung noch verfügbar?“",
      use4p: "Antwortet aus Ihren Angeboten und leitet ernsthafte Käufer an einen Makler weiter.",
      use5t: "E-Commerce",
      use5q: "„Wo ist meine Bestellung?“",
      use5p: "Beantwortet Versand- und Retourenfragen aus Ihren Shop-Richtlinien.",
      use6t: "Lokale Dienste",
      use6q: "„Was kostet ein Reparaturbesuch?“",
      use6p: "Angebot aus Ihrer Preisliste und Rückruf mit Ihrem Team.",
      priceEyebrow: "Preise",
      priceTitle: "Einfache Credits, keine Überraschungen",
      priceCredits: "Credits",
      pricePerMin: "18 Credits pro Anrufminute",
      calcLabel: "Monatliche Anrufminuten schätzen",
      calcNote: "Credits werden pro begonnener Minute eingehender Anrufe berechnet. Laden Sie $5 bis $500 im Workspace auf.",
      reviewEyebrow: "Kundenbewertungen",
      reviewTitle: "Was Unternehmen sagen",
      reviewSampleBanner: "Beispielbewertungen für die Layout-Vorschau — durch echte Kundenbewertungen ersetzen",
      reviewSampleTag: "Beispielbewertung — durch echte Kundenbewertungen ersetzen",
      review1: "„Es beantwortet Anrufe außerhalb der Zeiten aus unserer Preisliste. Wir verpassen keine Wochenendanfragen mehr.“",
      review1Who: "Beispiel — Klinikinhaberin",
      review2: "„Das Live-Transkript ist das Beste. Ich sehe jeden Anruf und greife bei Bedarf ein.“",
      review2Who: "Beispiel — Hotelmanager",
      review3: "„Einrichtung mit einer Website-URL. Romy antwortet nur aus unseren Dokumenten und übergibt dann.“",
      review3Who: "Beispiel — Restaurantinhaber",
      faqEyebrow: "FAQ",
      faqTitle: "Fragen, beantwortet",
      faq1q: "Was, wenn der Agent die Antwort nicht weiß?",
      faq1a: "Er sagt es, statt zu raten, und leitet den Anrufer mit kurzer Sprachnotiz ans Team weiter.",
      faq2q: "Können Anrufer einen Menschen verlangen?",
      faq2a: "Ja — 0 drücken oder einfach eine Person verlangen, RoamReady leitet ans Team weiter.",
      faq3q: "Welche Sprachen und Stimmen werden unterstützt?",
      faq3a: "Wählen Sie Sprache, Begrüßung, Ton und ElevenLabs-Stimme in den Workspace-Einstellungen.",
      faq4q: "Brauche ich eine eigene Nummer?",
      faq4a: "Kaufen Sie eine Twilio-Nummer in RoamReady und wählen Sie, welche Anrufe annimmt.",
      faq5q: "Wie funktionieren Credits?",
      faq5a: "Eingehende Anrufe kosten 18 Credits pro begonnener Minute. Kaufen Sie ein Paket oder laden Sie in Billing auf.",
      openDashboard: "Dashboard öffnen",
      heroEyebrow: "Echtzeit-Sprach-KI für Telefonanrufe",
      heroTitle: "Ihr Unternehmenswissen geht ans Telefon.",
      heroLead: "RoamReady ist ein Sprach-KI-Agent, der Kundenanrufe aus Ihren eigenen Dokumenten und Ihrer Website beantwortet — nicht durch Raten. Verfolgen Sie jedes Gespräch live und übergeben Sie Anrufer jederzeit an einen Menschen, wenn sie es wünschen.",
      openLive: "Live-Dashboard öffnen",
      liveCall: "Live-Anruf",
      liveSub: "Das Transkript aktualisiert sich beim Sprechen",
      liveTag: "LIVE",
      caller: "Anrufer",
      q1: "Wie sind Ihre Öffnungszeiten am Sonntag?",
      agentName: "Romy · RoamReady",
      a1: "Sonntags sind wir von 9 bis 18 Uhr geöffnet. Möchten Sie eine Wegbeschreibung zu unserem Büro?",
      q2: "Bitte verbinden Sie mich mit einer Person.",
      handoff: "Weiterleitung an Ihr Team mit gesprochener Zusammenfassung…",
      featuresEyebrow: "Was es kann",
      featuresTitle: "Alles, was eine kleine Support-Hotline braucht",
      f1t: "Antwortet aus Ihren Dokumenten",
      f1p: "Laden Sie Produkt- und Unternehmensdokumente hoch oder durchsuchen Sie die wichtigen Seiten Ihrer Website — Leistungen, Preise, Kontakt, Bedingungen. Der Agent antwortet nur aus diesem Wissen und sagt es, wenn er etwas nicht weiß.",
      f2t: "Natürliche Stimme, Ihre Wahl",
      f2p: "Wählen Sie Agentenname, Begrüßung, Antwortton, Sprache und ElevenLabs-Stimme. Anrufer können mitten im Satz unterbrechen, wie in einem echten Gespräch.",
      f3t: "Übergabe an Menschen integriert",
      f3p: "0 drücken, eine Person verlangen oder eine Frage außerhalb der Dokumente stellen — RoamReady leitet den Anruf mit kurzer gesprochener Zusammenfassung an Ihr Team weiter. Geschäftszeiten und Voicemail inklusive.",
      f4t: "Live-Transkript-Dashboard",
      f4p: "Verfolgen Sie jeden Anruf in Echtzeit, mit getrennten Sitzungen pro Anrufer und maskierten Telefonnummern. Viele Anrufer können gleichzeitig und vollständig isoliert betreut werden.",
      f5t: "Mehrere Nutzer mit Google-Anmeldung",
      f5p: "Jedes Google-Konto erhält einen eigenen privaten Wissensarbeitsbereich. Admins verwalten das Systemwissen für echte Anrufe, Nutzer und Anrufsteuerung.",
      f6t: "Telefoneinrichtung an einem Ort",
      f6p: "Finden und kaufen Sie eine Twilio-Nummer, wählen Sie die Empfangsnummer und stellen Sie Weiterleitung, Zeiten, Zeitzonen, Anruflimits, Spam-Blockierung und ein tägliches Minutenbudget ein.",
      howEyebrow: "So funktioniert es",
      howTitle: "In drei Schritten von Dokumenten zum klingelnden Telefon",
      s1t: "Bringen Sie ihm Ihr Geschäft bei",
      s1p: "Laden Sie Dokumente hoch oder fügen Sie Ihre Website-URL ein. RoamReady durchsucht nur die wichtigen Seiten und erstellt eine bearbeitbare Unternehmenszusammenfassung.",
      s2t: "Gestalten Sie den Agenten",
      s2p: "Benennen Sie den Agenten, legen Sie Begrüßung, Ton, Sprache und Stimme fest — und testen Sie Fragen im Dashboard vor jedem echten Anruf.",
      s3t: "Jeden Anruf beantworten",
      s3p: "Kunden wählen Ihre Nummer und sprechen ganz natürlich. Sie sehen das Live-Transkript, und RoamReady leitet bei Bedarf an einen Menschen weiter.",
      techEyebrow: "Technologie",
      techTitle: "Echtzeit-Stimme, fundierte Antworten",
      techP: "Bewährte Echtzeit-Infrastruktur für natürliche Anrufe, Antworten auf Basis Ihres Wissens und ein Live-Dashboard für jedes Gespräch.",
      techChip1: "Echtzeit-Anrufe",
      techChip2: "Auf Ihrem Wissen basierend",
      techChip3: "Live-Dashboard",
      ctaTitle: "Testen Sie den Arbeitsbereich noch heute",
      ctaP: "Melden Sie sich mit Google an, fügen Sie Ihr Unternehmenswissen hinzu und stellen Sie dem Agenten eine Frage.",
      footerDashboard: "Dashboard",
      privacy: "Datenschutz",
      about: "Über uns",
      contact: "Kontakt",
      faq: "FAQ",
      terms: "AGB"
    },
    pt: {
      pageTitle: "RoamReady — IA de voz que responde a partir do conhecimento da sua empresa",
      metaDescription: "O RoamReady é um agente de IA de voz em tempo real para chamadas telefônicas. Ele responde a partir dos seus documentos e site, mostra transcrição ao vivo e transfere para uma pessoa quando necessário.",
      switchLanguage: "Mudar idioma",
      openMenu: "Abrir menu",
      closeMenu: "Fechar menu",
      languageMenu: "Idioma",
      homeAria: "Página inicial do RoamReady",
      mainNavAria: "Navegação principal",
      exampleAria: "Exemplo de transcrição de chamada",
      footerAria: "Rodapé",
      navFeatures: "Recursos",
      navHow: "Como funciona",
      navTech: "Tecnologia",
      navDemo: "Demo",
      navUseCases: "Casos de uso",
      navPricing: "Preços",
      navFaq: "FAQ",
      heroCtaTry: "Testar o workspace",
      heroCtaWatch: "Ver a demo",
      heroTrust: "✓ Responde só dos seus documentos  ✓ Transferência para humano  ✓ Transcrição ao vivo",
      videoPlayLabel: "Ver a demo",
      techStrip: "Números Twilio · Vozes ElevenLabs · Edge Cloudflare",
      useEyebrow: "Casos de uso",
      useTitle: "Para empresas que vivem no telefone",
      use1t: "Clínicas",
      use1q: "“Posso marcar para amanhã?”",
      use1p: "Responde dos seus serviços e horários e transfere urgências para a equipe.",
      use2t: "Hotéis",
      use2q: "“O check-out tardio é possível?”",
      use2p: "Responde aos hóspedes a partir das suas políticas, dia e noite.",
      use3t: "Restaurantes",
      use3q: "“Tem mesa para seis hoje à noite?”",
      use3p: "Anota os detalhes no horário de pico e transfere quando precisa da equipe.",
      use4t: "Imobiliárias",
      use4q: "“O apartamento ainda está disponível?”",
      use4p: "Responde dos seus anúncios e transfere compradores sérios para um corretor.",
      use5t: "E-commerce",
      use5q: "“Onde está meu pedido?”",
      use5p: "Responde sobre entrega e devoluções a partir das políticas da loja.",
      use6t: "Serviços locais",
      use6q: "“Quanto custa uma visita de reparo?”",
      use6p: "Orça da sua tabela de preços e agenda o retorno da equipe.",
      priceEyebrow: "Preços",
      priceTitle: "Créditos simples, sem surpresas",
      priceCredits: "créditos",
      pricePerMin: "18 créditos por minuto de chamada",
      calcLabel: "Estime seus minutos mensais",
      calcNote: "Créditos são cobrados por minuto iniciado de chamadas recebidas. Recarregue de $5 a $500 no workspace.",
      reviewEyebrow: "Avaliações",
      reviewTitle: "O que as empresas dizem",
      reviewSampleBanner: "Avaliações de exemplo para prévia — substitua por avaliações reais",
      reviewSampleTag: "Avaliação de exemplo — substitua por avaliações reais",
      review1: "“Responde chamadas fora do horário da nossa tabela de preços. Paramos de perder pedidos de fim de semana.”",
      review1Who: "Exemplo — Dona de clínica",
      review2: "“A transcrição ao vivo é o melhor. Vejo cada chamada e entro quando precisa.”",
      review2Who: "Exemplo — Gerente de hotel",
      review3: "“Configuração com uma URL. A Romy só responde dos nossos documentos e transfere.”",
      review3Who: "Exemplo — Dono de restaurante",
      faqEyebrow: "FAQ",
      faqTitle: "Perguntas frequentes",
      faq1q: "E se o agente não souber a resposta?",
      faq1a: "Ele diz em vez de adivinhar e transfere para sua equipe com um resumo falado.",
      faq2q: "Podem pedir um humano?",
      faq2a: "Sim — aperte 0 ou peça uma pessoa e o RoamReady transfere para sua equipe.",
      faq3q: "Quais idiomas e vozes são suportados?",
      faq3a: "Escolha idioma, saudação, tom e voz ElevenLabs nas configurações do workspace.",
      faq4q: "Preciso do meu próprio número?",
      faq4a: "Compre um número Twilio dentro do RoamReady e escolha qual recebe chamadas.",
      faq5q: "Como funcionam os créditos?",
      faq5a: "Chamadas recebidas custam 18 créditos por minuto iniciado. Compre um pacote ou recarregue em Billing.",
      openDashboard: "Abrir painel",
      heroEyebrow: "IA de voz em tempo real para chamadas",
      heroTitle: "O conhecimento da sua empresa atendendo o telefone.",
      heroLead: "O RoamReady é um agente de IA de voz que responde às chamadas dos clientes a partir dos seus próprios documentos e site — sem adivinhar. Acompanhe cada conversa ao vivo e transfira para uma pessoa sempre que pedirem.",
      openLive: "Abrir o painel ao vivo",
      liveCall: "Chamada ao vivo",
      liveSub: "A transcrição é atualizada enquanto falam",
      liveTag: "AO VIVO",
      caller: "Quem liga",
      q1: "Qual é o horário de funcionamento no domingo?",
      agentName: "Romy · RoamReady",
      a1: "Funcionamos das 9h às 18h aos domingos. Quer indicações de como chegar ao nosso escritório?",
      q2: "Por favor, me transfira para uma pessoa.",
      handoff: "Transferindo para sua equipe com um resumo falado…",
      featuresEyebrow: "O que ele faz",
      featuresTitle: "Tudo o que uma pequena linha de suporte precisa",
      f1t: "Responde a partir dos seus documentos",
      f1p: "Envie documentos de produtos e da empresa ou rastreie as páginas importantes do seu site — serviços, preços, contato, termos. O agente responde apenas a partir desse conhecimento e avisa quando não sabe.",
      f2t: "Voz natural, você escolhe",
      f2p: "Escolha nome do agente, saudação, tom de resposta, idioma e voz ElevenLabs. Quem liga pode interromper no meio da frase, como numa conversa de verdade.",
      f3t: "Transferência para pessoa integrada",
      f3p: "Pressione 0, peça uma pessoa ou faça uma pergunta fora dos documentos — o RoamReady transfere a chamada para sua equipe com um breve resumo falado. Inclui horário comercial e caixa postal.",
      f4t: "Painel de transcrição ao vivo",
      f4p: "Acompanhe cada chamada enquanto acontece, com sessões separadas por pessoa e números mascarados. Muitas pessoas podem ser atendidas ao mesmo tempo, totalmente isoladas.",
      f5t: "Multiusuário com login do Google",
      f5p: "Cada conta Google tem seu próprio espaço de conhecimento privado. Administradores gerenciam o conhecimento do sistema usado em chamadas reais, usuários e controles de chamada.",
      f6t: "Configuração de telefone em um só lugar",
      f6p: "Encontre e compre um número Twilio, escolha qual número recebe chamadas e defina transferência, horários, fusos, limites de chamada, bloqueio de spam e orçamento diário de minutos.",
      howEyebrow: "Como funciona",
      howTitle: "Dos documentos ao telefone tocando em três passos",
      s1t: "Ensine sobre o seu negócio",
      s1p: "Envie documentos ou cole a URL do seu site. O RoamReady rastreia apenas as páginas importantes e cria um resumo editável da empresa.",
      s2t: "Molde o agente",
      s2p: "Dê nome ao agente, defina saudação, tom, idioma e voz — e teste perguntas no painel antes de qualquer chamada real.",
      s3t: "Atenda todas as chamadas",
      s3p: "Clientes ligam para o seu número e conversam naturalmente. Você vê a transcrição ao vivo e o RoamReady transfere para uma pessoa quando necessário.",
      techEyebrow: "Tecnologia",
      techTitle: "Voz em tempo real, respostas fundamentadas",
      techP: "Infraestrutura em tempo real comprovada para chamadas naturais, respostas baseadas no seu conhecimento e um painel ao vivo para cada conversa.",
      techChip1: "Chamadas em tempo real",
      techChip2: "Baseado no seu conhecimento",
      techChip3: "Painel ao vivo",
      ctaTitle: "Experimente o espaço de trabalho hoje",
      ctaP: "Entre com o Google, adicione o conhecimento da sua empresa e faça uma pergunta ao agente.",
      footerDashboard: "Painel",
      privacy: "Privacidade",
      about: "Sobre",
      contact: "Contato",
      faq: "FAQ",
      terms: "Termos"
    },
    hi: {
      pageTitle: "RoamReady — आपकी कंपनी के ज्ञान से जवाब देने वाला वॉइस AI",
      metaDescription: "RoamReady फ़ोन कॉल के लिए रीयल-टाइम वॉइस AI एजेंट है। यह आपके अपलोड किए गए दस्तावेज़ों और वेबसाइट से जवाब देता है, लाइव ट्रांसक्रिप्ट दिखाता है और ज़रूरत पड़ने पर कॉलर को इंसान से जोड़ता है।",
      switchLanguage: "भाषा बदलें",
      openMenu: "मेनू खोलें",
      closeMenu: "मेनू बंद करें",
      languageMenu: "भाषा",
      homeAria: "RoamReady होम",
      mainNavAria: "मुख्य नेविगेशन",
      exampleAria: "कॉल ट्रांसक्रिप्ट का उदाहरण",
      footerAria: "फ़ुटर",
      navFeatures: "सुविधाएँ",
      navHow: "यह कैसे काम करता है",
      navTech: "तकनीक",
      navDemo: "डेमो",
      navUseCases: "उपयोग के मामले",
      navPricing: "कीमत",
      navFaq: "FAQ",
      heroCtaTry: "वर्कस्पेस आज़माएँ",
      heroCtaWatch: "डेमो देखें",
      heroTrust: "✓ केवल आपके दस्तावेज़ों से जवाब  ✓ इंसान को ट्रांसफ़र  ✓ लाइव ट्रांसक्रिप्ट",
      videoPlayLabel: "डेमो देखें",
      techStrip: "Twilio नंबर · ElevenLabs आवाज़ें · Cloudflare एज पर बना",
      useEyebrow: "उपयोग के मामले",
      useTitle: "फ़ोन पर जीने वाले व्यवसायों के लिए",
      use1t: "क्लीनिक",
      use1q: "“क्या मैं कल की अपॉइंटमेंट बुक कर सकता हूँ?”",
      use1p: "आपकी सेवाओं और समय से जवाब देता है, ज़रूरी कॉल टीम को भेजता है।",
      use2t: "होटल",
      use2q: "“क्या लेट चेक-आउट संभव है?”",
      use2p: "आपकी नीतियों से दिन-रात मेहमानों के सवालों के जवाब देता है।",
      use3t: "रेस्तरां",
      use3q: "“क्या आज रात छह लोगों की टेबल है?”",
      use3p: "भीड़ में जानकारी लेता है और ज़रूरत पर स्टाफ़ को सौंपता है।",
      use4t: "रियल एस्टेट",
      use4q: "“क्या अपार्टमेंट अभी उपलब्ध है?”",
      use4p: "आपकी लिस्टिंग से जवाब देता है और गंभीर खरीदारों को एजेंट से जोड़ता है।",
      use5t: "ई-कॉमर्स",
      use5q: "“मेरा ऑर्डर कहाँ है?”",
      use5p: "डिलीवरी और रिटर्न के सवालों का जवाब स्टोर नीतियों से देता है।",
      use6t: "स्थानीय सेवाएँ",
      use6q: "“मरम्मत विज़िट कितने की है?”",
      use6p: "आपकी मूल्य सूची से अनुमान देता है और टीम की कॉलबैक बुक करता है।",
      priceEyebrow: "कीमत",
      priceTitle: "सरल क्रेडिट, कोई आश्चर्य नहीं",
      priceCredits: "क्रेडिट",
      pricePerMin: "प्रति कॉल मिनट 18 क्रेडिट",
      calcLabel: "मासिक कॉल मिनट का अनुमान लगाएँ",
      calcNote: "क्रेडिट आने वाली कॉल के शुरू हुए मिनट पर लगते हैं। वर्कस्पेस में $5 से $500 तक कोई भी राशि रिचार्ज करें।",
      reviewEyebrow: "ग्राहक समीक्षाएँ",
      reviewTitle: "व्यवसाय क्या कहते हैं",
      reviewSampleBanner: "लेआउट पूर्वावलोकन के लिए नमूना समीक्षाएँ — असली ग्राहक समीक्षाओं से बदलें",
      reviewSampleTag: "नमूना समीक्षा — असली ग्राहक समीक्षाओं से बदलें",
      review1: "“यह हमारी मूल्य सूची से काम के घंटों के बाद की कॉल का जवाब देता है। सप्ताहांत की पूछताछ छूटनी बंद हो गई।”",
      review1Who: "नमूना — क्लीनिक मालिक",
      review2: "“लाइव ट्रांसक्रिप्ट सबसे बढ़िया है। मैं हर कॉल देखता हूँ और ज़रूरत पर शामिल होता हूँ।”",
      review2Who: "नमूना — होटल प्रबंधक",
      review3: "“सेटअप में एक वेबसाइट URL लगा। Romy केवल हमारे दस्तावेज़ों से जवाब देकर सौंप देती है।”",
      review3Who: "नमूना — रेस्तरां मालिक",
      faqEyebrow: "FAQ",
      faqTitle: "सवाल, जवाब सहित",
      faq1q: "अगर एजेंट को जवाब न पता हो तो?",
      faq1a: "वह अनुमान लगाने के बजाय सच बताता है और छोटे बोले सारांश के साथ आपकी टीम को भेजता है।",
      faq2q: "क्या कॉलर इंसान से बात माँग सकता है?",
      faq2a: "हाँ — 0 दबाएँ या व्यक्ति माँगें, RoamReady आपकी टीम को ट्रांसफ़र करता है।",
      faq3q: "कौन सी भाषाएँ और आवाज़ें समर्थित हैं?",
      faq3a: "वर्कस्पेस सेटिंग में भाषा, अभिवादन, लहजा और ElevenLabs आवाज़ चुनें।",
      faq4q: "क्या मुझे अपना नंबर चाहिए?",
      faq4a: "RoamReady के अंदर Twilio नंबर खरीदें और चुनें कि कौन सा नंबर कॉल लेगा।",
      faq5q: "क्रेडिट कैसे काम करते हैं?",
      faq5a: "आने वाली कॉल पर शुरू हुए मिनट के 18 क्रेडिट लगते हैं। पैक खरीदें या Billing में रिचार्ज करें।",
      openDashboard: "डैशबोर्ड खोलें",
      heroEyebrow: "फ़ोन कॉल के लिए रीयल-टाइम वॉइस AI",
      heroTitle: "आपकी कंपनी का ज्ञान, फ़ोन का जवाब दे रहा है।",
      heroLead: "RoamReady एक वॉइस AI एजेंट है जो ग्राहकों की कॉल का जवाब आपके अपने दस्तावेज़ों और वेबसाइट से देता है — अंदाज़े से नहीं। हर बातचीत लाइव देखें और जब वे चाहें तो कॉलर को इंसान से जोड़ें।",
      openLive: "लाइव डैशबोर्ड खोलें",
      liveCall: "लाइव कॉल",
      liveSub: "बोलते समय ट्रांसक्रिप्ट अपडेट होता है",
      liveTag: "लाइव",
      caller: "कॉलर",
      q1: "रविवार को आपके खुलने का समय क्या है?",
      agentName: "Romy · RoamReady",
      a1: "हम रविवार को सुबह 9 बजे से शाम 6 बजे तक खुले रहते हैं। क्या आप हमारे कार्यालय का रास्ता जानना चाहेंगे?",
      q2: "कृपया मुझे किसी व्यक्ति से जोड़ दीजिए।",
      handoff: "बोले गए सारांश के साथ आपकी टीम को ट्रांसफ़र कर रहे हैं…",
      featuresEyebrow: "यह क्या करता है",
      featuresTitle: "एक छोटी सपोर्ट लाइन को जो कुछ चाहिए",
      f1t: "आपके दस्तावेज़ों से जवाब",
      f1p: "उत्पाद और कंपनी के दस्तावेज़ अपलोड करें, या अपनी वेबसाइट के महत्वपूर्ण पेज क्रॉल करें — सेवाएँ, कीमत, संपर्क, शर्तें। एजेंट केवल उसी ज्ञान से जवाब देता है और न जानने पर बता देता है।",
      f2t: "प्राकृतिक आवाज़, आपकी पसंद",
      f2p: "एजेंट का नाम, अभिवादन, जवाब का लहजा, भाषा और ElevenLabs आवाज़ चुनें। कॉलर असली बातचीत की तरह वाक्य के बीच में टोक सकते हैं।",
      f3t: "इंसान को सौंपना अंतर्निहित",
      f3p: "0 दबाएँ, व्यक्ति से बात माँगें, या दस्तावेज़ों से बाहर का सवाल पूछें — RoamReady छोटे बोले गए सारांश के साथ कॉल आपकी टीम को ट्रांसफ़र करता है। कार्य समय और वॉइसमेल शामिल हैं।",
      f4t: "लाइव ट्रांसक्रिप्ट डैशबोर्ड",
      f4p: "हर कॉल को होते हुए देखें, हर कॉलर के लिए अलग सत्र और छिपे हुए फ़ोन नंबरों के साथ। कई कॉलरों को एक साथ, पूरी तरह अलग-अलग संभाला जा सकता है।",
      f5t: "Google साइन-इन के साथ मल्टी-यूज़र",
      f5p: "हर Google खाते को अपना निजी ज्ञान वर्कस्पेस मिलता है। एडमिन असली फ़ोन कॉल में इस्तेमाल होने वाले सिस्टम ज्ञान, उपयोगकर्ताओं और कॉल नियंत्रणों का प्रबंधन करते हैं।",
      f6t: "फ़ोन सेटअप एक ही जगह",
      f6p: "Twilio नंबर खोजें और खरीदें, चुनें कि कौन-सा नंबर कॉल लेगा, और ट्रांसफ़र, समय, टाइमज़ोन, कॉल सीमाएँ, स्पैम ब्लॉकिंग व दैनिक मिनट बजट सेट करें।",
      howEyebrow: "यह कैसे काम करता है",
      howTitle: "दस्तावेज़ों से बजते फ़ोन तक तीन कदमों में",
      s1t: "इसे अपना व्यवसाय सिखाएँ",
      s1p: "दस्तावेज़ अपलोड करें या अपनी वेबसाइट का URL चिपकाएँ। RoamReady केवल महत्वपूर्ण पेज क्रॉल करता है और संपादन योग्य कंपनी सारांश बनाता है।",
      s2t: "एजेंट को आकार दें",
      s2p: "एजेंट का नाम रखें, अभिवादन, लहजा, भाषा और आवाज़ सेट करें — फिर किसी असली कॉल से पहले डैशबोर्ड में सवाल आज़माएँ।",
      s3t: "हर कॉल का जवाब दें",
      s3p: "ग्राहक आपके नंबर पर कॉल करके स्वाभाविक रूप से बात करते हैं। आप लाइव ट्रांसक्रिप्ट देखते हैं, और ज़रूरत पड़ने पर RoamReady इंसान को ट्रांसफ़र करता है।",
      techEyebrow: "तकनीक",
      techTitle: "रीयल-टाइम आवाज़, आधारित उत्तर",
      techP: "प्राकृतिक कॉल के लिए सिद्ध रीयल-टाइम इंफ्रास्ट्रक्चर, आपके ज्ञान पर आधारित उत्तर और हर बातचीत के लिए लाइव डैशबोर्ड।",
      techChip1: "रीयल-टाइम कॉल",
      techChip2: "आपके ज्ञान पर आधारित",
      techChip3: "लाइव डैशबोर्ड",
      ctaTitle: "आज ही वर्कस्पेस आज़माएँ",
      ctaP: "Google से साइन इन करें, अपनी कंपनी का ज्ञान जोड़ें और एजेंट से सवाल पूछें।",
      footerDashboard: "डैशबोर्ड",
      privacy: "गोपनीयता",
      about: "परिचय",
      contact: "संपर्क",
      faq: "FAQ",
      terms: "शर्तें"
    }
  };

  var toggle = document.getElementById("home-lang-toggle");
  var menu = document.getElementById("home-lang-menu");
  var label = document.getElementById("home-lang-label");
  var items = Array.prototype.slice.call(
    document.querySelectorAll("button[data-home-lang]")
  );
  var currentLang = "en";

  function normalizeLang(value) {
    if (!value) return "en";
    var code = String(value).trim().toLowerCase().split("-")[0];
    return Object.prototype.hasOwnProperty.call(I18N, code) ? code : "en";
  }

  function readStoredLang() {
    try {
      return normalizeLang(window.localStorage.getItem(STORAGE_KEY));
    } catch (err) {
      return "en";
    }
  }

  function storeLang(lang) {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch (err) {
      /* Storage may be unavailable (private mode); language still applies. */
    }
  }

  function setMenuOpen(open) {
    if (!toggle || !menu) return;
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  function isMenuOpen() {
    return Boolean(menu && !menu.hidden);
  }

  function applyLanguage(lang) {
    currentLang = normalizeLang(lang);
    var dict = I18N[currentLang];
    var fallback = I18N.en;

    document.documentElement.lang = currentLang;
    document.title = dict.pageTitle || fallback.pageTitle;

    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", dict.metaDescription || fallback.metaDescription);

    var nodes = document.querySelectorAll("[data-home-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-home-i18n");
      var text = dict[key] != null ? dict[key] : fallback[key];
      if (text != null) nodes[i].textContent = text;
    }

    if (toggle) {
      var switchLabel = dict.switchLanguage || fallback.switchLanguage;
      toggle.setAttribute("aria-label", switchLabel);
      toggle.setAttribute("title", switchLabel);
    }
    if (menu) menu.setAttribute("aria-label", dict.languageMenu || fallback.languageMenu);
    if (label) label.textContent = currentLang.toUpperCase();

    var brand = document.querySelector(".brand");
    if (brand) brand.setAttribute("aria-label", dict.homeAria || fallback.homeAria);
    var menuToggle = document.getElementById("home-menu-toggle");
    if (menuToggle) menuToggle.setAttribute("aria-label", dict.openMenu || fallback.openMenu);
    var menuClose = document.getElementById("home-menu-close");
    if (menuClose) menuClose.setAttribute("aria-label", dict.closeMenu || fallback.closeMenu);
    var mainNav = document.querySelector(".site-header nav");
    if (mainNav) mainNav.setAttribute("aria-label", dict.mainNavAria || fallback.mainNavAria);
    var callCard = document.querySelector(".call-card");
    if (callCard) callCard.setAttribute("aria-label", dict.exampleAria || fallback.exampleAria);
    var footerNav = document.querySelector("footer nav");
    if (footerNav) footerNav.setAttribute("aria-label", dict.footerAria || fallback.footerAria);

    if (typeof updateChatLabels === "function") updateChatLabels();
    items.forEach(function (item) {
      var selected = item.getAttribute("data-home-lang") === currentLang;
      item.setAttribute("aria-checked", String(selected));
      item.setAttribute("aria-selected", String(selected));
      item.classList.toggle("selected", selected);
    });
  }

  function selectLanguage(lang) {
    applyLanguage(lang);
    storeLang(currentLang);
    setMenuOpen(false);
    if (isMobileMenuOpen()) {
      setMobileMenuOpen(false);
      var menuToggle = document.getElementById("home-menu-toggle");
      if (menuToggle) menuToggle.focus();
    } else if (toggle) toggle.focus();
  }

  /* Mobile hamburger: header collapses to brand + toggle; the main nav
     becomes a drawer holding links, language picker and dashboard CTA. */
  var mobileToggle = document.getElementById("home-menu-toggle");
  var mobileClose = document.getElementById("home-menu-close");
  var mobileNav = document.getElementById("home-main-nav");
  var mobileBackdrop = document.getElementById("home-menu-backdrop");

  function isMobileMenuOpen() {
    return Boolean(mobileNav && mobileNav.classList.contains("open"));
  }

  function setMobileMenuOpen(open) {
    if (!mobileNav || !mobileToggle) return;
    mobileNav.classList.toggle("open", open);
    mobileToggle.setAttribute("aria-expanded", String(open));
    if (mobileBackdrop) mobileBackdrop.hidden = !open;
    document.body.classList.toggle("menu-open", open);
    if (!open) setMenuOpen(false);
  }

  if (mobileToggle && mobileNav) {
    mobileToggle.addEventListener("click", function (event) {
      event.stopPropagation();
      setMobileMenuOpen(!isMobileMenuOpen());
      if (isMobileMenuOpen() && mobileClose) mobileClose.focus();
    });
    if (mobileClose) {
      mobileClose.addEventListener("click", function () {
        setMobileMenuOpen(false);
        mobileToggle.focus();
      });
    }
    if (mobileBackdrop) {
      mobileBackdrop.addEventListener("click", function () {
        setMobileMenuOpen(false);
        mobileToggle.focus();
      });
    }
    mobileNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { setMobileMenuOpen(false); });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isMobileMenuOpen() && !isMenuOpen()) {
        setMobileMenuOpen(false);
        mobileToggle.focus();
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 620 && isMobileMenuOpen()) setMobileMenuOpen(false);
    });
  }

  if (toggle && menu) {
    toggle.addEventListener("click", function (event) {
      event.stopPropagation();
      setMenuOpen(!isMenuOpen());
    });

    items.forEach(function (item, index) {
      item.addEventListener("click", function () {
        selectLanguage(item.getAttribute("data-home-lang"));
      });
      item.addEventListener("keydown", function (event) {
        var nextIndex = null;
        if (event.key === "ArrowDown") nextIndex = (index + 1) % items.length;
        else if (event.key === "ArrowUp") nextIndex = (index - 1 + items.length) % items.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = items.length - 1;
        if (nextIndex !== null) {
          event.preventDefault();
          items[nextIndex].focus();
        }
      });
    });

    document.addEventListener("click", function (event) {
      if (!isMenuOpen()) return;
      var wrap = toggle.closest ? toggle.closest(".lang-wrap") : null;
      if (wrap ? !wrap.contains(event.target) : event.target !== toggle && !menu.contains(event.target)) {
        setMenuOpen(false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isMenuOpen()) {
        setMenuOpen(false);
        toggle.focus();
      }
    });
  }

  /* Keep other open tabs (homepage or dashboard) in sync. */
  window.addEventListener("storage", function (event) {
    if (event.key === STORAGE_KEY) {
      applyLanguage(event.newValue);
    } else if (event.key === null) {
      applyLanguage(readStoredLang());
    }
  });


  /* Homepage Login: plain OAuth redirect link (/auth/google/start),
     same flow as the dashboard. No GIS script, no popup. Signed-in
     visitors see Dashboard instead. */
  var loginButtons = Array.prototype.slice.call(
    document.querySelectorAll(".home-login-btn")
  );
  function hasSession() {
    try {
      return Boolean(window.sessionStorage.getItem("roamreadyUserToken")) ||
        document.cookie.split(";").some(function (part) {
          return part.trim().indexOf("roamready_signed_in=") === 0;
        });
    } catch (err) { return false; }
  }
  function syncLoginButtons() {
    var signedIn = hasSession();
    loginButtons.forEach(function (btn) {
      btn.textContent = signedIn ? "Dashboard" : "Login";
      btn.setAttribute("href", signedIn ? "/dashboard" : "/auth/google/start");
      btn.removeAttribute("disabled");
      btn.setAttribute("aria-busy", "false");
    });
  }
  loginButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (typeof setMobileMenuOpen === "function") setMobileMenuOpen(false);
    });
  });
  syncLoginButtons();

  /* Homepage popup chat: session-only history in memory, rendered
     with textContent (visitor text is never HTML). Answers come
     from /api/home-chat (Worker -> Vercel proxy -> Cloudflare AI,
     gateway fallback). Guests get 3 free messages, then leave an
     email lead (Setting > Email) to keep chatting. */
  var CHAT_I18N = {
    en: { open: "Chat", openAria: "Chat with RoamReady", title: "RoamReady assistant", subtitle: "Ask about RoamReady", close: "Close chat", placeholder: "Ask about RoamReady…", send: "Send message", inputLabel: "Your message", greeting: "Hi! I can explain how RoamReady answers phone calls from your company knowledge. What would you like to know?", thinking: "Thinking…", error: "Sorry, chat is unavailable right now. Please try again, or click Login to try the workspace.", rate: "Too many messages. Please wait a minute and try again.", newChat: "New chat", emailTitle: "Continue chatting", emailNote: "You've used your 3 free messages. Enter your email to keep chatting — we'll only use it to follow up about RoamReady.", emailLabel: "Email address", emailSubmit: "Continue", emailInvalid: "Please enter a valid email address.", emailThanks: "Thanks! You can keep chatting now.", emailError: "Sorry, we couldn't save your email. Please try again.", suggestions: ["How does RoamReady work?", "Can it forward calls to a person?", "How do I try it?"] },
    vi: { open: "Chat", openAria: "Chat với RoamReady", title: "Trợ lý RoamReady", subtitle: "Hỏi về RoamReady", close: "Đóng chat", placeholder: "Hỏi về RoamReady…", send: "Gửi tin nhắn", inputLabel: "Tin nhắn của bạn", greeting: "Chào anh/chị! Em có thể giải thích cách RoamReady trả lời cuộc gọi từ kiến thức doanh nghiệp. Anh/chị muốn biết điều gì ạ?", thinking: "Đang trả lời…", error: "Xin lỗi, chat đang tạm thời không dùng được. Anh/chị thử lại, hoặc bấm Login để dùng thử không gian làm việc.", rate: "Anh/chị gửi hơi nhanh. Chờ một phút rồi thử lại giúp em nhé.", newChat: "Chat mới", emailTitle: "Tiếp tục trò chuyện", emailNote: "Anh/chị đã dùng hết 3 tin nhắn miễn phí. Nhập email để chat tiếp nhé — RoamReady chỉ dùng email để liên hệ lại về sản phẩm.", emailLabel: "Địa chỉ email", emailSubmit: "Tiếp tục", emailInvalid: "Anh/chị nhập email hợp lệ giúp em nhé.", emailThanks: "Cảm ơn anh/chị! Giờ mình chat tiếp được rồi ạ.", emailError: "Xin lỗi, em chưa lưu được email. Anh/chị thử lại giúp em nhé.", suggestions: ["RoamReady hoạt động thế nào?", "Có chuyển cuộc gọi cho nhân viên không?", "Dùng thử bằng cách nào?"] },
    ja: { open: "チャット", openAria: "RoamReadyとチャット", title: "RoamReadyアシスタント", subtitle: "RoamReadyについて質問", close: "チャットを閉じる", placeholder: "RoamReadyについて質問…", send: "メッセージを送信", inputLabel: "あなたのメッセージ", greeting: "こんにちは！RoamReadyが会社の知識から電話に応答する仕組みをご説明できます。何をお知りになりたいですか？", thinking: "考え中…", error: "申し訳ありません。現在チャットを利用できません。もう一度お試しいただくか、Loginからワークスペースをお試しください。", rate: "メッセージが多すぎます。1分待ってからもう一度お試しください。", newChat: "新しいチャット", emailTitle: "チャットを続ける", emailNote: "無料メッセージ3件を使い切りました。続けるにはメールアドレスを入力してください。RoamReadyのご連絡にのみ使用します。", emailLabel: "メールアドレス", emailSubmit: "続ける", emailInvalid: "有効なメールアドレスを入力してください。", emailThanks: "ありがとうございます！チャットを続けられます。", emailError: "メールを保存できませんでした。もう一度お試しください。", suggestions: ["RoamReadyの仕組みは？", "担当者へ転送できますか？", "どうやって試せますか？"] },
    ko: { open: "채팅", openAria: "RoamReady와 채팅", title: "RoamReady 도우미", subtitle: "RoamReady에 대해 질문하세요", close: "채팅 닫기", placeholder: "RoamReady에 대해 질문…", send: "메시지 보내기", inputLabel: "메시지", greeting: "안녕하세요! RoamReady가 회사 지식으로 전화에 답하는 방식을 설명해 드릴 수 있습니다. 무엇이 궁금하신가요?", thinking: "생각 중…", error: "죄송합니다. 지금은 채팅을 사용할 수 없습니다. 다시 시도하거나 Login을 눌러 워크스페이스를 체험해 보세요.", rate: "메시지가 너무 많습니다. 1분 뒤 다시 시도해 주세요.", newChat: "새 채팅", emailTitle: "채팅 계속하기", emailNote: "무료 메시지 3개를 모두 사용했습니다. 계속 채팅하려면 이메일을 입력해 주세요. RoamReady 연락에만 사용합니다.", emailLabel: "이메일 주소", emailSubmit: "계속", emailInvalid: "유효한 이메일 주소를 입력해 주세요.", emailThanks: "감사합니다! 이제 계속 채팅할 수 있습니다.", emailError: "이메일을 저장하지 못했습니다. 다시 시도해 주세요.", suggestions: ["RoamReady는 어떻게 작동하나요?", "담당자에게 연결할 수 있나요?", "어떻게 체험하나요?"] },
    zh: { open: "聊天", openAria: "与 RoamReady 聊天", title: "RoamReady 助手", subtitle: "询问 RoamReady", close: "关闭聊天", placeholder: "询问 RoamReady…", send: "发送消息", inputLabel: "您的消息", greeting: "您好！我可以介绍 RoamReady 如何根据公司知识接听电话。您想了解什么？", thinking: "思考中…", error: "抱歉，聊天暂时不可用。请重试，或点击 Login 试用工作区。", rate: "消息太多了。请等一分钟再试。", newChat: "新聊天", emailTitle: "继续聊天", emailNote: "您已用完 3 条免费消息。请输入邮箱继续聊天——我们只会用它联系您了解 RoamReady。", emailLabel: "邮箱地址", emailSubmit: "继续", emailInvalid: "请输入有效的邮箱地址。", emailThanks: "谢谢！现在可以继续聊天了。", emailError: "抱歉，未能保存您的邮箱，请重试。", suggestions: ["RoamReady 如何工作？", "能转接人工吗？", "如何试用？"] },
    es: { open: "Chat", openAria: "Chatear con RoamReady", title: "Asistente de RoamReady", subtitle: "Pregunta sobre RoamReady", close: "Cerrar chat", placeholder: "Pregunta sobre RoamReady…", send: "Enviar mensaje", inputLabel: "Tu mensaje", greeting: "¡Hola! Puedo explicarte cómo RoamReady responde llamadas desde el conocimiento de tu empresa. ¿Qué quieres saber?", thinking: "Pensando…", error: "Lo siento, el chat no está disponible ahora. Inténtalo de nuevo o pulsa Login para probar el espacio de trabajo.", rate: "Demasiados mensajes. Espera un minuto e inténtalo de nuevo.", newChat: "Nuevo chat", emailTitle: "Seguir chateando", emailNote: "Ya usaste tus 3 mensajes gratis. Ingresa tu correo para seguir chateando; solo lo usaremos para contactarte sobre RoamReady.", emailLabel: "Correo electrónico", emailSubmit: "Continuar", emailInvalid: "Ingresa un correo válido.", emailThanks: "¡Gracias! Ya puedes seguir chateando.", emailError: "No pudimos guardar tu correo. Inténtalo de nuevo.", suggestions: ["¿Cómo funciona RoamReady?", "¿Puede transferir a una persona?", "¿Cómo lo pruebo?"] },
    fr: { open: "Chat", openAria: "Discuter avec RoamReady", title: "Assistant RoamReady", subtitle: "Posez vos questions sur RoamReady", close: "Fermer le chat", placeholder: "Posez une question sur RoamReady…", send: "Envoyer le message", inputLabel: "Votre message", greeting: "Bonjour ! Je peux expliquer comment RoamReady répond aux appels à partir des connaissances de votre entreprise. Que souhaitez-vous savoir ?", thinking: "Réflexion…", error: "Désolé, le chat est indisponible pour le moment. Réessayez ou cliquez sur Login pour essayer l'espace de travail.", rate: "Trop de messages. Attendez une minute puis réessayez.", newChat: "Nouveau chat", emailTitle: "Continuer la discussion", emailNote: "Vous avez utilisé vos 3 messages gratuits. Entrez votre e-mail pour continuer ; nous l'utiliserons uniquement pour vous recontacter au sujet de RoamReady.", emailLabel: "Adresse e-mail", emailSubmit: "Continuer", emailInvalid: "Veuillez entrer une adresse e-mail valide.", emailThanks: "Merci ! Vous pouvez continuer la discussion.", emailError: "Impossible d'enregistrer votre e-mail. Réessayez.", suggestions: ["Comment fonctionne RoamReady ?", "Peut-il transférer à une personne ?", "Comment l'essayer ?"] },
    de: { open: "Chat", openAria: "Mit RoamReady chatten", title: "RoamReady-Assistent", subtitle: "Fragen zu RoamReady", close: "Chat schließen", placeholder: "Frage zu RoamReady…", send: "Nachricht senden", inputLabel: "Ihre Nachricht", greeting: "Hallo! Ich kann erklären, wie RoamReady Anrufe aus Ihrem Unternehmenswissen beantwortet. Was möchten Sie wissen?", thinking: "Denke nach…", error: "Entschuldigung, der Chat ist gerade nicht verfügbar. Bitte erneut versuchen oder per Login den Arbeitsbereich testen.", rate: "Zu viele Nachrichten. Bitte eine Minute warten und erneut versuchen.", newChat: "Neuer Chat", emailTitle: "Weiter chatten", emailNote: "Sie haben Ihre 3 kostenlosen Nachrichten verbraucht. Geben Sie Ihre E-Mail ein, um weiter zu chatten – wir nutzen sie nur für Rückfragen zu RoamReady.", emailLabel: "E-Mail-Adresse", emailSubmit: "Weiter", emailInvalid: "Bitte geben Sie eine gültige E-Mail-Adresse ein.", emailThanks: "Danke! Sie können jetzt weiter chatten.", emailError: "Ihre E-Mail konnte nicht gespeichert werden. Bitte erneut versuchen.", suggestions: ["Wie funktioniert RoamReady?", "Kann es an eine Person weiterleiten?", "Wie kann ich es testen?"] },
    pt: { open: "Chat", openAria: "Conversar com o RoamReady", title: "Assistente RoamReady", subtitle: "Pergunte sobre o RoamReady", close: "Fechar chat", placeholder: "Pergunte sobre o RoamReady…", send: "Enviar mensagem", inputLabel: "Sua mensagem", greeting: "Olá! Posso explicar como o RoamReady responde chamadas a partir do conhecimento da sua empresa. O que você quer saber?", thinking: "Pensando…", error: "Desculpe, o chat está indisponível agora. Tente de novo ou clique em Login para experimentar o espaço de trabalho.", rate: "Mensagens demais. Aguarde um minuto e tente de novo.", newChat: "Novo chat", emailTitle: "Continuar conversando", emailNote: "Você usou suas 3 mensagens gratuitas. Informe seu e-mail para continuar; usaremos apenas para falar sobre o RoamReady.", emailLabel: "Endereço de e-mail", emailSubmit: "Continuar", emailInvalid: "Informe um e-mail válido.", emailThanks: "Obrigado! Agora você pode continuar conversando.", emailError: "Não foi possível salvar seu e-mail. Tente de novo.", suggestions: ["Como o RoamReady funciona?", "Ele transfere para uma pessoa?", "Como experimento?"] },
    hi: { open: "चैट", openAria: "RoamReady से चैट करें", title: "RoamReady सहायक", subtitle: "RoamReady के बारे में पूछें", close: "चैट बंद करें", placeholder: "RoamReady के बारे में पूछें…", send: "संदेश भेजें", inputLabel: "आपका संदेश", greeting: "नमस्ते! मैं बता सकता हूँ कि RoamReady आपकी कंपनी के ज्ञान से फ़ोन कॉल का जवाब कैसे देता है। आप क्या जानना चाहेंगे?", thinking: "सोच रहा हूँ…", error: "क्षमा करें, चैट अभी उपलब्ध नहीं है। फिर कोशिश करें या Login दबाकर वर्कस्पेस आज़माएँ।", rate: "बहुत ज़्यादा संदेश। एक मिनट रुककर फिर कोशिश करें।", newChat: "नई चैट", emailTitle: "चैट जारी रखें", emailNote: "आप अपने 3 मुफ़्त संदेश उपयोग कर चुके हैं। चैट जारी रखने के लिए अपना ईमेल दर्ज करें — हम इसका उपयोग केवल RoamReady के बारे में संपर्क के लिए करेंगे।", emailLabel: "ईमेल पता", emailSubmit: "जारी रखें", emailInvalid: "कृपया एक मान्य ईमेल पता दर्ज करें।", emailThanks: "धन्यवाद! अब आप चैट जारी रख सकते हैं।", emailError: "आपका ईमेल सहेजा नहीं जा सका। कृपया फिर कोशिश करें।", suggestions: ["RoamReady कैसे काम करता है?", "क्या यह इंसान को ट्रांसफ़र करता है?", "मैं इसे कैसे आज़माऊँ?"] }
  };
  var chatToggle = document.getElementById("home-chat-toggle");
  var chatPanel = document.getElementById("home-chat-panel");
  var chatClose = document.getElementById("home-chat-close");
  var chatMessages = document.getElementById("home-chat-messages");
  var chatSuggestions = document.getElementById("home-chat-suggestions");
  var chatForm = document.getElementById("home-chat-form");
  var chatInput = document.getElementById("home-chat-input");
  var chatSend = document.getElementById("home-chat-send");
  var chatNew = document.getElementById("home-chat-new");
  var emailGate = document.getElementById("home-chat-email-gate");
  var emailInput = document.getElementById("home-chat-email");
  var emailSubmit = document.getElementById("home-chat-email-submit");
  var emailError = document.getElementById("home-chat-email-error");
  var chatHistory = [];
  var chatBusy = false;
  var chatGreeted = false;
  /* Email gate: guests get 3 free messages in total (starting a new
     chat does not reset the count), then leave an email to continue.
     Signed-in visitors and unlocked browsers never see the gate. */
  var FREE_GUEST_MESSAGES = 3;
  function storedChatValue(key) {
    try { return window.localStorage.getItem(key) || ""; } catch (err) { return ""; }
  }
  function storeChatValue(key, value) {
    try { window.localStorage.setItem(key, value); } catch (err) { /* private mode */ }
  }
  var guestMessageCount = parseInt(storedChatValue("roamreadyChatGuestCount"), 10) || 0;
  var chatLeadId = storedChatValue("roamreadyChatLeadId");
  function chatUnlocked() { return hasSession() || Boolean(chatLeadId); }
  function emailGateRequired() {
    return !chatUnlocked() && guestMessageCount >= FREE_GUEST_MESSAGES;
  }
  function showEmailError(text) {
    if (!emailError) return;
    emailError.textContent = text || "";
    emailError.hidden = !text;
  }
  function syncEmailGate(focusEmail) {
    var required = emailGateRequired();
    if (emailGate) emailGate.hidden = !required;
    if (chatInput) chatInput.disabled = required || chatBusy;
    if (chatSend) chatSend.disabled = required || chatBusy;
    renderChatSuggestions();
    if (required && focusEmail && emailInput) emailInput.focus();
    return required;
  }

  function chatDict() { return CHAT_I18N[currentLang] || CHAT_I18N.en; }
  function updateChatLabels() {
    var d = chatDict();
    var label = document.getElementById("home-chat-toggle-label");
    if (label) label.textContent = d.open;
    if (chatToggle) chatToggle.setAttribute("aria-label", d.openAria);
    var title = document.getElementById("home-chat-title");
    if (title) title.textContent = d.title;
    var subtitle = document.getElementById("home-chat-subtitle");
    if (subtitle) subtitle.textContent = d.subtitle;
    if (chatClose) chatClose.setAttribute("aria-label", d.close);
    if (chatInput) chatInput.setAttribute("placeholder", d.placeholder);
    var inputLabel = document.getElementById("home-chat-input-label");
    if (inputLabel) inputLabel.textContent = d.inputLabel;
    if (chatSend) chatSend.setAttribute("aria-label", d.send);
    if (chatNew) {
      chatNew.setAttribute("aria-label", d.newChat);
      chatNew.setAttribute("title", d.newChat);
    }
    var emailTitle = document.getElementById("home-chat-email-title");
    if (emailTitle) emailTitle.textContent = d.emailTitle;
    var emailNote = document.getElementById("home-chat-email-note");
    if (emailNote) emailNote.textContent = d.emailNote;
    var emailLabel = document.getElementById("home-chat-email-label");
    if (emailLabel) emailLabel.textContent = d.emailLabel;
    if (emailSubmit) emailSubmit.textContent = d.emailSubmit;
    renderChatSuggestions();
  }
  function renderChatSuggestions() {
    if (!chatSuggestions) return;
    chatSuggestions.replaceChildren();
    if (chatHistory.length > 0 || emailGateRequired()) { chatSuggestions.hidden = true; return; }
    chatSuggestions.hidden = false;
    chatDict().suggestions.forEach(function (text) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "home-chat-chip";
      chip.textContent = text;
      chip.addEventListener("click", function () { sendChat(text); });
      chatSuggestions.appendChild(chip);
    });
  }
  function appendChatMessage(role, text) {
    var bubble = document.createElement("div");
    bubble.className = "home-chat-msg " + role;
    bubble.textContent = text;
    chatMessages.appendChild(bubble);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return bubble;
  }
  function setChatOpen(open) {
    if (!chatPanel || !chatToggle) return;
    chatPanel.hidden = !open;
    chatToggle.setAttribute("aria-expanded", String(open));
    if (open) {
      if (!chatGreeted) {
        chatGreeted = true;
        appendChatMessage("assistant", chatDict().greeting);
        renderChatSuggestions();
      }
      if (!syncEmailGate(false) && chatInput) chatInput.focus();
      else if (emailInput) emailInput.focus();
    } else {
      chatToggle.focus();
    }
  }
  function startNewChat() {
    if (chatBusy || !chatMessages) return;
    chatHistory = [];
    chatMessages.replaceChildren();
    chatGreeted = true;
    appendChatMessage("assistant", chatDict().greeting);
    showEmailError("");
    if (!syncEmailGate(false) && chatInput) chatInput.focus();
    else if (emailInput) emailInput.focus();
  }
  function submitChatEmail() {
    if (!emailInput || chatBusy) return;
    var email = emailInput.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
      showEmailError(chatDict().emailInvalid);
      emailInput.focus();
      return;
    }
    chatBusy = true;
    showEmailError("");
    if (emailSubmit) emailSubmit.disabled = true;
    var questions = chatHistory
      .filter(function (m) { return m.role === "user"; })
      .map(function (m) { return m.content; })
      .slice(0, FREE_GUEST_MESSAGES);
    fetch("/api/home-chat/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, language: currentLang, questions: questions }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data };
      });
    }).then(function (result) {
      if (result.data && result.data.ok && result.data.leadId) {
        chatLeadId = String(result.data.leadId);
        storeChatValue("roamreadyChatLeadId", chatLeadId);
        storeChatValue("roamreadyChatEmail", email);
        appendChatMessage("assistant", chatDict().emailThanks);
      } else {
        showEmailError(result.status === 400 ? chatDict().emailInvalid : chatDict().emailError);
      }
    }).catch(function () {
      showEmailError(chatDict().emailError);
    }).then(function () {
      chatBusy = false;
      if (emailSubmit) emailSubmit.disabled = false;
      if (!syncEmailGate(false) && chatInput) chatInput.focus();
      else if (emailInput) emailInput.focus();
    });
  }
  function sendChat(rawText) {
    var text = String(rawText || "").trim().slice(0, 1000);
    if (!text || chatBusy || !chatMessages) return;
    if (emailGateRequired()) { syncEmailGate(true); return; }
    chatBusy = true;
    if (!chatUnlocked()) {
      guestMessageCount += 1;
      storeChatValue("roamreadyChatGuestCount", String(guestMessageCount));
    }
    chatHistory.push({ role: "user", content: text });
    if (chatHistory.length > 12) chatHistory = chatHistory.slice(-12);
    appendChatMessage("user", text);
    renderChatSuggestions();
    var typing = appendChatMessage("assistant typing", chatDict().thinking);
    if (chatInput) { chatInput.value = ""; chatInput.disabled = true; }
    if (chatSend) chatSend.disabled = true;
    fetch("/api/home-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: chatHistory,
        language: currentLang,
        leadId: chatLeadId,
        userTurns: chatUnlocked() ? 0 : guestMessageCount,
      }),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data };
      });
    }).then(function (result) {
      typing.remove();
      if (result.data && result.data.ok && typeof result.data.reply === "string") {
        chatHistory.push({ role: "assistant", content: result.data.reply });
        if (chatHistory.length > 12) chatHistory = chatHistory.slice(-12);
        appendChatMessage("assistant", result.data.reply);
      } else if (result.status === 403 && result.data && result.data.code === "email_required") {
        guestMessageCount = Math.max(guestMessageCount, FREE_GUEST_MESSAGES);
        storeChatValue("roamreadyChatGuestCount", String(guestMessageCount));
      } else {
        appendChatMessage("error", result.status === 429 ? chatDict().rate : chatDict().error);
      }
    }).catch(function () {
      typing.remove();
      appendChatMessage("error", chatDict().error);
    }).then(function () {
      chatBusy = false;
      /* After the 3rd guest message the email gate appears here. */
      if (!syncEmailGate(false) && chatInput) chatInput.focus();
      else if (emailInput) emailInput.focus();
    });
  }
  if (chatToggle && chatPanel) {
    chatToggle.addEventListener("click", function () {
      setChatOpen(chatPanel.hidden);
    });
    if (chatClose) chatClose.addEventListener("click", function () { setChatOpen(false); });
    if (chatNew) chatNew.addEventListener("click", startNewChat);
    if (emailGate) {
      emailGate.addEventListener("submit", function (event) {
        event.preventDefault();
        submitChatEmail();
      });
    }
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !chatPanel.hidden) setChatOpen(false);
    });
    if (chatForm) {
      chatForm.addEventListener("submit", function (event) {
        event.preventDefault();
        sendChat(chatInput ? chatInput.value : "");
      });
    }
    if (chatInput) {
      chatInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          sendChat(chatInput.value);
        }
      });
    }
    updateChatLabels();
  }

  applyLanguage(readStoredLang());
  syncLoginButtons();
})();


/* Homepage v2: hero demo video + pricing calculator.
   Paste the real YouTube link into YOUTUBE_DEMO_URL when the demo video
   is published; until then the play button shows a "coming soon" note.
   The iframe is only created after a click (lazy-load). */
(function () {
  var YOUTUBE_DEMO_URL = "";
  function isVi() {
    try { return String(window.localStorage.getItem("roamreadyLang") || "").toLowerCase().indexOf("vi") === 0; }
    catch (e) { return false; }
  }
  function youtubeId(url) {
    var m = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : "";
  }
  var frame = document.getElementById("demo-video-frame");
  var play = document.getElementById("demo-video-play");
  var note = document.getElementById("demo-video-note");
  function playDemo() {
    var id = youtubeId(YOUTUBE_DEMO_URL);
    if (!id) {
      if (note) {
        note.textContent = isVi() ? "Video demo sắp ra mắt" : "Demo video coming soon";
        note.hidden = false;
      }
      return;
    }
    if (!frame) return;
    var iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
    iframe.title = "RoamReady demo video";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
    iframe.allowFullscreen = true;
    frame.innerHTML = "";
    frame.appendChild(iframe);
  }
  if (play) play.addEventListener("click", playDemo);
  var watch = document.getElementById("hero-watch-demo");
  if (watch) watch.addEventListener("click", function () {
    if (frame) frame.scrollIntoView({ behavior: "smooth", block: "center" });
    playDemo();
  });

  var tryBtn = document.getElementById("hero-try-btn");
  if (tryBtn) {
    var signedIn = false;
    try {
      signedIn = Boolean(window.sessionStorage.getItem("roamreadyUserToken")) ||
        document.cookie.split(";").some(function (part) {
          return part.trim().indexOf("roamready_signed_in=") === 0;
        });
    } catch (e) { signedIn = false; }
    if (signedIn) tryBtn.setAttribute("href", "/dashboard");
  }
  var slider = document.getElementById("calc-minutes");
  var output = document.getElementById("calc-output");
  var PACKS = [
    { price: 10, credits: 1050 },
    { price: 25, credits: 2875 },
    { price: 50, credits: 6500 }
  ];
  function renderCalc() {
    if (!slider || !output) return;
    var minutes = Number(slider.value) || 0;
    var credits = minutes * 18;
    var pack = null;
    for (var i = 0; i < PACKS.length; i++) {
      if (PACKS[i].credits >= credits) { pack = PACKS[i]; break; }
    }
    var fmt = function (n) { return n.toLocaleString(isVi() ? "vi-VN" : "en-US"); };
    if (isVi()) {
      output.textContent = fmt(minutes) + " phút → " + fmt(credits) + " credits" +
        (pack ? " · gói $" + pack.price + " (" + fmt(Math.floor(pack.credits / 18)) + " phút)" : " · nạp tùy chọn trong workspace");
    } else {
      output.textContent = fmt(minutes) + " min → " + fmt(credits) + " credits" +
        (pack ? " · $" + pack.price + " pack (" + fmt(Math.floor(pack.credits / 18)) + " min)" : " · custom top-up in the workspace");
    }
  }
  if (slider) {
    slider.addEventListener("input", renderCalc);
    renderCalc();
  }
})();
