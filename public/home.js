"use strict";
/* Homepage language dropdown + legacy dashboard hash redirect.
   Old dashboard links pointed at /#live, /#knowledge, /#phone, /#setting, /#users
   and /#script. The homepage now lives at /, the dashboard at
   /dashboard — send those legacy hashes to the dashboard, tab intact.
   Language choice shares the dashboard's localStorage key so picking a
   language here (or there) applies in both places. */
(function () {
  var tab = location.hash.replace("#", "");
  if (["live", "knowledge", "phone", "setting", "users", "script"].indexOf(tab) !== -1) {
    location.replace("/dashboard#" + tab);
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
      agentName: "RoamReady agent",
      a1: "We are open from 9 AM to 6 PM on Sundays. Would you like directions to our office?",
      q2: "Please connect me to a person.",
      handoff: "Forwarding to your team with a spoken summary…",
      featuresEyebrow: "What it does",
      featuresTitle: "Everything a small support line needs",
      f1t: "Answers from your documents",
      f1p: "Upload product and company documents, or crawl the important pages of your website — services, pricing, contact, terms. The agent answers only from that knowledge and says so when it does not know.",
      f2t: "Natural voice, your choice",
      f2p: "Pick the agent name, greeting, reply tone, language and ElevenLabs voice. Callers can interrupt mid-sentence, just like a real conversation.",
      f3t: "Human handoff built in",
      f3p: "Press 0, ask for a person, or hit a question outside the documents — RoamReady forwards the call to your team with a short spoken summary. Business hours and voicemail included.",
      f4t: "Live transcript dashboard",
      f4p: "Follow each call as it happens, with separate sessions per caller and masked phone numbers. Many callers can be handled at the same time, fully isolated.",
      f5t: "Multi-user with Google sign-in",
      f5p: "Every Google account gets its own private knowledge workspace. Admins manage the system knowledge used on real phone calls, users, and call controls.",
      f6t: "Phone setup in one place",
      f6p: "Find and buy a Twilio number, choose which number receives calls, set forwarding, hours, timezones, call limits, spam blocking and a daily minute budget.",
      howEyebrow: "How it works",
      howTitle: "From documents to a ringing phone in three steps",
      s1t: "Teach it your business",
      s1p: "Upload documents or paste your website URL. RoamReady crawls only the important pages and builds an editable company summary.",
      s2t: "Shape the agent",
      s2p: "Name the agent, set the greeting, tone, language and voice — then test questions in the dashboard before any real call.",
      s3t: "Answer every call",
      s3p: "Customers dial your number and talk naturally. You watch the live transcript, and RoamReady forwards to a human when needed.",
      techEyebrow: "Technology",
      techTitle: "Built on proven real-time infrastructure",
      techP: "Twilio Conversation Relay handles speech recognition, text-to-speech and turn-taking over a secure WebSocket. Gemini generates grounded answers from your knowledge, and Cloudflare Workers with Durable Objects runs the agent and dashboard at the edge — one isolated session per call.",
      tech1: "Real-time voice, interruptions, ElevenLabs voices",
      tech2: "Fast answers grounded in your documents",
      tech3: "Edge hosting, Durable Objects per call",
      tech4: "Durable knowledge, users and call history",
      ctaTitle: "Try the workspace today",
      ctaP: "Sign in with Google, add your company knowledge, and ask the agent a question.",
      footerDashboard: "Dashboard",
      privacy: "Privacy"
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
      agentName: "Trợ lý RoamReady",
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
      techTitle: "Xây dựng trên hạ tầng thời gian thực đã được kiểm chứng",
      techP: "Twilio Conversation Relay xử lý nhận dạng giọng nói, chuyển văn bản thành giọng nói và lượt nói qua WebSocket bảo mật. Gemini tạo câu trả lời có căn cứ từ kiến thức của bạn, và Cloudflare Workers với Durable Objects chạy trợ lý và bảng điều khiển tại biên — mỗi cuộc gọi một phiên tách biệt.",
      tech1: "Giọng nói thời gian thực, ngắt lời, giọng ElevenLabs",
      tech2: "Câu trả lời nhanh có căn cứ từ tài liệu của bạn",
      tech3: "Lưu trữ tại biên, Durable Objects cho mỗi cuộc gọi",
      tech4: "Kiến thức, người dùng và lịch sử cuộc gọi bền vững",
      ctaTitle: "Dùng thử không gian làm việc hôm nay",
      ctaP: "Đăng nhập bằng Google, thêm kiến thức doanh nghiệp và hỏi trợ lý một câu.",
      footerDashboard: "Bảng điều khiển",
      privacy: "Quyền riêng tư"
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
      agentName: "RoamReadyエージェント",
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
      techTitle: "実績あるリアルタイム基盤の上に構築",
      techP: "Twilio Conversation Relayが安全なWebSocket経由で音声認識、音声合成、ターン制御を処理します。Geminiが知識に基づく回答を生成し、Cloudflare WorkersとDurable Objectsがエッジでエージェントとダッシュボードを実行します——通話ごとに分離されたセッションです。",
      tech1: "リアルタイム音声、割り込み、ElevenLabs音声",
      tech2: "文書に基づく高速な回答",
      tech3: "エッジホスティング、通話ごとのDurable Objects",
      tech4: "永続的な知識、ユーザー、通話履歴",
      ctaTitle: "今日ワークスペースを試す",
      ctaP: "Googleでログインし、会社の知識を追加して、エージェントに質問してみてください。",
      footerDashboard: "ダッシュボード",
      privacy: "プライバシー"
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
      agentName: "RoamReady 에이전트",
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
      techTitle: "검증된 실시간 인프라 위에 구축",
      techP: "Twilio Conversation Relay가 보안 WebSocket을 통해 음성 인식, 음성 합성, 차례 주고받기를 처리합니다. Gemini가 지식에 근거한 답을 생성하고, Cloudflare Workers와 Durable Objects가 엣지에서 에이전트와 대시보드를 실행합니다 — 통화마다 분리된 세션입니다.",
      tech1: "실시간 음성, 끼어들기, ElevenLabs 음성",
      tech2: "문서에 근거한 빠른 답변",
      tech3: "엣지 호스팅, 통화별 Durable Objects",
      tech4: "지속되는 지식, 사용자, 통화 기록",
      ctaTitle: "오늘 워크스페이스 체험하기",
      ctaP: "Google로 로그인하고, 회사 지식을 추가한 뒤 에이전트에게 질문해 보세요.",
      footerDashboard: "대시보드",
      privacy: "개인정보"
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
      agentName: "RoamReady 助手",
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
      techTitle: "构建于成熟的实时基础设施之上",
      techP: "Twilio Conversation Relay 通过安全 WebSocket 处理语音识别、文本转语音和轮次控制。Gemini 根据您的知识生成有依据的回答，Cloudflare Workers 与 Durable Objects 在边缘运行助手和控制台——每通电话一个隔离会话。",
      tech1: "实时语音、打断、ElevenLabs 语音",
      tech2: "基于文档的快速回答",
      tech3: "边缘托管，每通电话一个 Durable Object",
      tech4: "持久的知识、用户和通话记录",
      ctaTitle: "今天就试用工作区",
      ctaP: "使用 Google 登录，添加公司知识，向助手提问。",
      footerDashboard: "控制台",
      privacy: "隐私"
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
      agentName: "Agente RoamReady",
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
      techTitle: "Construido sobre infraestructura en tiempo real probada",
      techP: "Twilio Conversation Relay gestiona el reconocimiento de voz, la síntesis de voz y los turnos mediante un WebSocket seguro. Gemini genera respuestas fundamentadas en tu conocimiento, y Cloudflare Workers con Durable Objects ejecuta el agente y el panel en el borde: una sesión aislada por llamada.",
      tech1: "Voz en tiempo real, interrupciones, voces de ElevenLabs",
      tech2: "Respuestas rápidas fundamentadas en tus documentos",
      tech3: "Alojamiento en el borde, Durable Objects por llamada",
      tech4: "Conocimiento, usuarios e historial de llamadas duraderos",
      ctaTitle: "Prueba el espacio de trabajo hoy",
      ctaP: "Inicia sesión con Google, añade el conocimiento de tu empresa y haz una pregunta al agente.",
      footerDashboard: "Panel",
      privacy: "Privacidad"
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
      agentName: "Agent RoamReady",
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
      techTitle: "Construit sur une infrastructure temps réel éprouvée",
      techP: "Twilio Conversation Relay gère la reconnaissance vocale, la synthèse vocale et les tours de parole via un WebSocket sécurisé. Gemini génère des réponses fondées sur vos connaissances, et Cloudflare Workers avec Durable Objects exécute l'agent et le tableau de bord en périphérie — une session isolée par appel.",
      tech1: "Voix en temps réel, interruptions, voix ElevenLabs",
      tech2: "Réponses rapides fondées sur vos documents",
      tech3: "Hébergement en périphérie, Durable Objects par appel",
      tech4: "Connaissances, utilisateurs et historique d'appels durables",
      ctaTitle: "Essayez l'espace de travail aujourd'hui",
      ctaP: "Connectez-vous avec Google, ajoutez les connaissances de votre entreprise et posez une question à l'agent.",
      footerDashboard: "Tableau de bord",
      privacy: "Confidentialité"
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
      agentName: "RoamReady-Agent",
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
      techTitle: "Auf bewährter Echtzeit-Infrastruktur gebaut",
      techP: "Twilio Conversation Relay übernimmt Spracherkennung, Text-to-Speech und Sprecherwechsel über einen sicheren WebSocket. Gemini erzeugt fundierte Antworten aus Ihrem Wissen, und Cloudflare Workers mit Durable Objects betreibt Agent und Dashboard am Edge — eine isolierte Sitzung pro Anruf.",
      tech1: "Echtzeit-Stimme, Unterbrechungen, ElevenLabs-Stimmen",
      tech2: "Schnelle, in Ihren Dokumenten fundierte Antworten",
      tech3: "Edge-Hosting, Durable Objects pro Anruf",
      tech4: "Dauerhaftes Wissen, Nutzer und Anrufverlauf",
      ctaTitle: "Testen Sie den Arbeitsbereich noch heute",
      ctaP: "Melden Sie sich mit Google an, fügen Sie Ihr Unternehmenswissen hinzu und stellen Sie dem Agenten eine Frage.",
      footerDashboard: "Dashboard",
      privacy: "Datenschutz"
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
      agentName: "Agente RoamReady",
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
      techTitle: "Construído sobre infraestrutura em tempo real comprovada",
      techP: "O Twilio Conversation Relay cuida do reconhecimento de fala, texto para voz e turnos de conversa por um WebSocket seguro. O Gemini gera respostas fundamentadas no seu conhecimento, e o Cloudflare Workers com Durable Objects executa o agente e o painel na borda — uma sessão isolada por chamada.",
      tech1: "Voz em tempo real, interrupções, vozes ElevenLabs",
      tech2: "Respostas rápidas fundamentadas nos seus documentos",
      tech3: "Hospedagem na borda, Durable Objects por chamada",
      tech4: "Conhecimento, usuários e histórico de chamadas duráveis",
      ctaTitle: "Experimente o espaço de trabalho hoje",
      ctaP: "Entre com o Google, adicione o conhecimento da sua empresa e faça uma pergunta ao agente.",
      footerDashboard: "Painel",
      privacy: "Privacidade"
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
      agentName: "RoamReady एजेंट",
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
      techTitle: "सिद्ध रीयल-टाइम इंफ़्रास्ट्रक्चर पर बना",
      techP: "Twilio Conversation Relay सुरक्षित WebSocket पर स्पीच रिकग्निशन, टेक्स्ट-टू-स्पीच और बारी-बारी बातचीत संभालता है। Gemini आपके ज्ञान से आधारित जवाब बनाता है, और Cloudflare Workers, Durable Objects के साथ, एजेंट व डैशबोर्ड को एज पर चलाता है — हर कॉल के लिए अलग सत्र।",
      tech1: "रीयल-टाइम आवाज़, टोकना, ElevenLabs आवाज़ें",
      tech2: "आपके दस्तावेज़ों पर आधारित तेज़ जवाब",
      tech3: "एज होस्टिंग, हर कॉल के लिए Durable Objects",
      tech4: "स्थायी ज्ञान, उपयोगकर्ता और कॉल इतिहास",
      ctaTitle: "आज ही वर्कस्पेस आज़माएँ",
      ctaP: "Google से साइन इन करें, अपनी कंपनी का ज्ञान जोड़ें और एजेंट से सवाल पूछें।",
      footerDashboard: "डैशबोर्ड",
      privacy: "गोपनीयता"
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
