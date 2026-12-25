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
      pageTitle: "AI Receptionist, Customer-Care Calls & WhatsApp Summaries | RoamReady",
      metaDescription: "RoamReady is an AI voice agent for small business. It answers inbound calls from your company knowledge, makes customer-care calls, and sends a clear summary of every conversation to your WhatsApp. No monthly fee — top up from $5.",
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
      navDemo: "Product",
      navUseCases: "Use cases",
      navPricing: "Pricing",
      navFaq: "FAQ",
      heroCtaTry: "Start for $5",
      heroCtaWatch: "Hear it answer",
      heroTrust: "Inbound + outbound · WhatsApp summaries · Human handoff · No monthly fee",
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
      priceTitle: "From $5.",
      priceCredits: "credits",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AI VOICE AGENT · INBOUND + OUTBOUND · LIVE 24/7",
      heroTitle: "Never miss a call.",
      heroTitle2: "Never miss a follow-up.",
      heroLead: "Your AI agent answers inbound calls, makes customer-care calls, and sends a clear summary of every conversation to your WhatsApp.",
      openLive: "Open the live dashboard",
      liveCall: "Live call",
      liveSub: "Transcript updates as people speak",
      liveTag: "LIVE",
      caller: "Caller",
      q1: "Are you open Sunday?",
      agentName: "Romy · AI Agent",
      incomingCall: "Incoming call",
      outboundCall: "Outbound customer-care call",
      whatsappSummaryTitle: "WhatsApp summary sent",
      whatsappSummaryBody: "Customer confirmed Friday 10 AM · Next: send directions",
      cap1t: "Answers inbound calls",
      cap1p: "From your business knowledge, 24/7.",
      cap2t: "Calls your customers",
      cap2p: "Care, reminders and follow-up calls.",
      cap3t: "Summaries on WhatsApp",
      cap3p: "Outcome and next step after every call.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "Frequently asked questions",
      bottomFaqSub: "Everything you need to know before your AI agent starts answering and calling.",
      bottomFaq1q: "Can the AI agent call my customers?",
      bottomFaq1a: "Yes. It can make customer-care, reminder and follow-up calls from your approved contact list.",
      bottomFaq2q: "How do WhatsApp call summaries work?",
      bottomFaq2a: "After each inbound or outbound conversation, RoamReady sends the outcome and next step to your linked WhatsApp.",
      bottomFaq3q: "What does the agent answer from?",
      bottomFaq3a: "Your business documents, website and setup information — not made-up answers.",
      bottomFaq4q: "Which languages and voices are supported?",
      bottomFaq4a: "The agent can speak with callers in multiple languages using the voice you choose.",
      bottomFaq5q: "What happens when a caller asks for a human?",
      bottomFaq5a: "RoamReady can hand the call to your team using your forwarding setup.",
      bottomFaq6q: "How much does it cost?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "View all FAQs →",
      a1: "Yes — 9 AM to 6 PM. Want directions?",
      q2: "Please connect me to a person.",
      handoff: "Forwarding to your team with a spoken summary…",
      featuresEyebrow: "What it does",
      featuresTitle: "Everything a small support line needs",
      f1t: "Answers from your documents",
      f1p: "Upload documents or crawl your website. The agent answers only from that knowledge — and says so when it does not know.",
      f2t: "Natural voice, your choice",
      f2p: "Pick the agent name, greeting, tone, language and ElevenLabs voice. Callers can interrupt mid-sentence.",
      f3t: "Human handoff ready",
      f3p: "Press 0 or ask for a person — the call forwards to your team with a spoken summary. Hours and voicemail included.",
      f4t: "Live transcript dashboard",
      f4p: "Follow each call live, with separate sessions per caller and masked phone numbers.",
      f5t: "Multi-user with Google sign-in",
      f5p: "Every Google account gets its own private knowledge workspace and call controls.",
      f6t: "Phone setup in one place",
      f6p: "Buy a Twilio number, set forwarding, hours, timezones, call limits and spam blocking in one place.",
      howEyebrow: "How it works",
      howTitle: "From documents to a ringing phone in three steps",
      s1t: "Teach it",
      s1p: "Upload documents or paste your website URL. RoamReady crawls only the important pages and builds an editable company summary.",
      s2t: "Get a number",
      s2p: "Name the agent, set the greeting, tone, language and voice — then test questions in the dashboard before any real call.",
      s3t: "Calls answered",
      s3p: "Customers dial your number and talk naturally. You watch the live transcript, and RoamReady forwards to a human when needed.",
      techEyebrow: "Technology",
      techTitle: "Real-time voice, grounded answers",
      techP: "Proven real-time infrastructure for natural calls, answers grounded in your knowledge, and a live dashboard for every conversation.",
      techChip1: "Real-time calls",
      techChip2: "Answered from your docs",
      techChip3: "Live dashboard",
      ctaTitle: "Try the workspace today",
      ctaP: "Sign in with Google, add your company knowledge, and ask the agent a question.",
      footerDashboard: "Dashboard",
      footerAffiliate: "Affiliate",
      footerProduct: "Product", footerCompany: "Company", footerContact: "Contact", footerWhatsAppQr: "Scan to chat on WhatsApp", footerWhatsAppQrAria: "Scan to chat with RoamReady on WhatsApp, +1 930 200 6868", footerWhatsAppQrAlt: "WhatsApp QR code for +1 930 200 6868",
      footerTagline: "AI voice concierge for businesses — answers customer calls, makes customer-care calls, and sends WhatsApp summaries.",
      privacy: "Privacy",
      about: "About",
      contact: "Contact",
      faq: "FAQ",
      terms: "Terms",
      brandTag: "Voice Concierge",
      signIn: "Sign in",
      capabilitiesAria: "Inbound, outbound and WhatsApp summaries",
      socialAria: "RoamReady on social media",
      companyAria: "Company",
      contactEmailLabel: "Email",
      contactPhoneLabel: "Phone",
      contactAddressLabel: "Address",
      videoPlayAria: "Play RoamReady demo video",
      demoVideoTitle: "RoamReady demo video",
      demoComingSoon: "Demo video coming soon",
      ogImageAlt: "RoamReady — Never miss a business call again"
    },
    vi: {
      pageTitle: "AI Agent nghe gọi, gọi chăm sóc khách hàng và gửi tóm tắt WhatsApp | RoamReady",
      metaDescription: "RoamReady là AI agent giọng nói cho doanh nghiệp nhỏ. AI trả lời cuộc gọi đến từ kiến thức công ty, gọi chăm sóc khách hàng và gửi bản tóm tắt rõ ràng của mọi cuộc trò chuyện về WhatsApp. Không phí tháng — nạp từ $5.",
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
      navDemo: "Sản phẩm",
      navUseCases: "Trường hợp dùng",
      navPricing: "Bảng giá",
      navFaq: "Hỏi đáp",
      heroCtaTry: "Bắt đầu $5",
      heroCtaWatch: "Nghe AI trả lời",
      heroTrust: "Gọi đến + gọi đi · Tóm tắt WhatsApp · Chuyển người thật · Không phí tháng",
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
      priceTitle: "From $5.",
      priceCredits: "credits",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● TRỢ LÝ GIỌNG NÓI AI · GỌI ĐẾN + GỌI ĐI · LIVE 24/7",
      heroTitle: "Đừng bỏ lỡ cuộc gọi.",
      heroTitle2: "Đừng bỏ lỡ lần chăm sóc nào.",
      heroLead: "AI agent trả lời cuộc gọi đến, chủ động gọi chăm sóc khách hàng và gửi bản tóm tắt rõ ràng của mọi cuộc trò chuyện về WhatsApp của bạn.",
      openLive: "Mở bảng điều khiển trực tiếp",
      liveCall: "Cuộc gọi trực tiếp",
      liveSub: "Bản ghi cập nhật khi mọi người nói",
      liveTag: "TRỰC TIẾP",
      caller: "Người gọi",
      q1: "Chủ nhật có mở cửa không?",
      agentName: "Romy · AI Agent",
      incomingCall: "Cuộc gọi đến",
      outboundCall: "Cuộc gọi chăm sóc khách hàng",
      whatsappSummaryTitle: "Đã gửi tóm tắt WhatsApp",
      whatsappSummaryBody: "Khách xác nhận thứ Sáu 10:00 · Tiếp theo: gửi chỉ đường",
      cap1t: "Trả lời cuộc gọi đến",
      cap1p: "Từ kiến thức doanh nghiệp của bạn, 24/7.",
      cap2t: "Gọi cho khách hàng",
      cap2p: "Chăm sóc, nhắc lịch và chăm sóc tiếp nối.",
      cap3t: "Tóm tắt trên WhatsApp",
      cap3p: "Kết quả và việc tiếp theo sau mỗi cuộc gọi.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "Câu hỏi thường gặp",
      bottomFaqSub: "Mọi điều bạn cần biết trước khi AI agent bắt đầu nghe và gọi.",
      bottomFaq1q: "AI agent có gọi cho khách hàng của tôi được không?",
      bottomFaq1a: "Có. Agent có thể gọi chăm sóc, nhắc lịch và theo dõi tiếp nối từ danh sách liên hệ đã được phê duyệt.",
      bottomFaq2q: "Tóm tắt cuộc gọi WhatsApp hoạt động thế nào?",
      bottomFaq2a: "Sau mỗi cuộc trò chuyện gọi đến hoặc gọi ra, RoamReady gửi kết quả và việc cần làm tiếp về WhatsApp đã liên kết.",
      bottomFaq3q: "Agent trả lời dựa trên gì?",
      bottomFaq3a: "Tài liệu doanh nghiệp, website và thông tin thiết lập của bạn — không bịa câu trả lời.",
      bottomFaq4q: "Hỗ trợ ngôn ngữ và giọng nói nào?",
      bottomFaq4a: "Agent có thể trò chuyện với người gọi bằng nhiều ngôn ngữ với giọng nói bạn chọn.",
      bottomFaq5q: "Khi người gọi yêu cầu gặp người thật thì sao?",
      bottomFaq5a: "RoamReady có thể chuyển cuộc gọi cho đội của bạn theo thiết lập chuyển tiếp.",
      bottomFaq6q: "Chi phí bao nhiêu?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "Xem tất cả FAQ →",
      a1: "Có — 9 giờ sáng đến 6 giờ chiều. Bạn cần chỉ đường không?",
      q2: "Vui lòng nối máy cho tôi với một nhân viên.",
      handoff: "Đang chuyển cho đội của bạn kèm tóm tắt bằng giọng nói…",
      featuresEyebrow: "Chức năng",
      featuresTitle: "Mọi thứ một đường dây hỗ trợ nhỏ cần",
      f1t: "Trả lời từ tài liệu của bạn",
      f1p: "Tải lên tài liệu sản phẩm và doanh nghiệp, hoặc quét các trang quan trọng trên website — dịch vụ, giá, liên hệ, điều khoản. Trợ lý chỉ trả lời từ kiến thức đó và sẽ nói rõ khi không biết.",
      f2t: "Giọng nói tự nhiên, do bạn chọn",
      f2p: "Chọn tên trợ lý, lời chào, giọng điệu trả lời, ngôn ngữ và giọng ElevenLabs. Người gọi có thể ngắt lời giữa câu, giống như trò chuyện thật.",
      f3t: "Sẵn sàng chuyển người thật",
      f3p: "Bấm phím 0, yêu cầu gặp nhân viên, hoặc hỏi điều ngoài tài liệu — RoamReady chuyển cuộc gọi cho đội của bạn kèm tóm tắt ngắn bằng giọng nói. Có cả giờ làm việc và hộp thư thoại.",
      f4t: "Bảng điều khiển bản ghi trực tiếp",
      f4p: "Theo dõi từng cuộc gọi khi đang diễn ra, với phiên riêng cho mỗi người gọi và số điện thoại được che. Nhiều người gọi có thể được xử lý cùng lúc, hoàn toàn tách biệt.",
      f5t: "Nhiều người dùng với đăng nhập Google",
      f5p: "Mỗi tài khoản Google có không gian kiến thức riêng tư. Quản trị viên quản lý kiến thức hệ thống dùng cho cuộc gọi thật, người dùng và điều khiển cuộc gọi.",
      f6t: "Thiết lập điện thoại tại một nơi",
      f6p: "Tìm và mua số Twilio, chọn số nhận cuộc gọi, đặt chuyển tiếp, giờ làm việc, múi giờ, giới hạn cuộc gọi, chặn thư rác và ngân sách phút hằng ngày.",
      howEyebrow: "Cách hoạt động",
      howTitle: "Từ tài liệu đến điện thoại đổ chuông trong ba bước",
      s1t: "Dạy AI",
      s1p: "Tải tài liệu lên hoặc dán URL website. RoamReady chỉ quét các trang quan trọng và tạo bản tóm tắt doanh nghiệp có thể chỉnh sửa.",
      s2t: "Lấy số điện thoại",
      s2p: "Đặt tên trợ lý, lời chào, giọng điệu, ngôn ngữ và giọng nói — rồi kiểm tra câu hỏi trong bảng điều khiển trước mọi cuộc gọi thật.",
      s3t: "Cuộc gọi được trả lời",
      s3p: "Khách hàng gọi số của bạn và trò chuyện tự nhiên. Bạn xem bản ghi trực tiếp, và RoamReady chuyển cho nhân viên khi cần.",
      techEyebrow: "Công nghệ",
      techTitle: "Giọng nói thời gian thực, câu trả lời có căn cứ",
      techP: "Hạ tầng thời gian thực đã được kiểm chứng cho cuộc gọi tự nhiên, câu trả lời dựa trên kiến thức của bạn và bảng điều khiển trực tiếp cho mọi cuộc trò chuyện.",
      techChip1: "Cuộc gọi thời gian thực",
      techChip2: "Trả lời từ tài liệu của bạn",
      techChip3: "Bảng điều khiển trực tiếp",
      ctaTitle: "Dùng thử không gian làm việc hôm nay",
      ctaP: "Đăng nhập bằng Google, thêm kiến thức doanh nghiệp và hỏi trợ lý một câu.",
      footerDashboard: "Bảng điều khiển",
      footerAffiliate: "Affiliate",
      footerProduct: "Sản phẩm", footerCompany: "Công ty", footerContact: "Liên hệ", footerWhatsAppQr: "Quét để chat WhatsApp", footerWhatsAppQrAria: "Quét để chat WhatsApp với RoamReady, +1 930 200 6868", footerWhatsAppQrAlt: "Mã QR WhatsApp cho số +1 930 200 6868",
      footerTagline: "Trợ lý giọng nói AI cho doanh nghiệp — trả lời cuộc gọi khách hàng, gọi chăm sóc khách hàng và gửi tóm tắt WhatsApp.",
      privacy: "Quyền riêng tư",
      about: "Giới thiệu",
      contact: "Liên hệ",
      faq: "FAQ",
      terms: "Điều khoản",
      brandTag: "Trợ lý giọng nói",
      signIn: "Đăng nhập",
      capabilitiesAria: "Gọi đến, gọi đi và tóm tắt WhatsApp",
      socialAria: "RoamReady trên mạng xã hội",
      companyAria: "Công ty",
      contactEmailLabel: "Email",
      contactPhoneLabel: "Điện thoại",
      contactAddressLabel: "Địa chỉ",
      videoPlayAria: "Phát video demo RoamReady",
      demoVideoTitle: "Video demo RoamReady",
      demoComingSoon: "Video demo sắp ra mắt",
      ogImageAlt: "RoamReady — Không bỏ lỡ cuộc gọi kinh doanh nào nữa"
    },
    ja: {
      pageTitle: "AI受付・お客様へのケアコール・WhatsApp要約 | RoamReady",
      metaDescription: "RoamReadyは中小企業向けAI音声エージェントです。会社の知識から着信に応答し、お客様へケアコールをかけ、すべての会話の要約をWhatsAppへ送ります。月額料金なし、$5からチャージできます。",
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
      navDemo: "製品",
      navUseCases: "活用例",
      navPricing: "料金",
      navFaq: "FAQ",
      heroCtaTry: "$5で開始",
      heroCtaWatch: "回答を聞く",
      heroTrust: "着信 + 発信 · WhatsApp要約 · 人への引き継ぎ · 月額料金なし",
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
      priceTitle: "From $5.",
      priceCredits: "クレジット",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AI音声エージェント · 着信 + 発信 · 24時間対応",
      heroTitle: "電話を逃さない。",
      heroTitle2: "フォローアップも逃さない。",
      heroLead: "AIエージェントが着信に応答し、お客様へケアコールをかけ、すべての会話の要約をWhatsAppへ送ります。",
      openLive: "ライブダッシュボードを開く",
      liveCall: "ライブ通話",
      liveSub: "話すそばから文字起こしが更新されます",
      liveTag: "ライブ",
      caller: "発信者",
      q1: "日曜日は開いていますか？",
      agentName: "Romy · AI Agent",
      incomingCall: "着信中",
      outboundCall: "お客様へのケアコール",
      whatsappSummaryTitle: "WhatsAppへ要約を送信しました",
      whatsappSummaryBody: "お客様が金曜10時を確認 · 次：道案内を送信",
      cap1t: "着信に応答",
      cap1p: "会社の知識から24時間対応。",
      cap2t: "お客様へ電話",
      cap2p: "ケア、リマインダー、フォローアップ。",
      cap3t: "WhatsAppで要約",
      cap3p: "通話ごとに結果と次の対応をお知らせします。",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "よくある質問",
      bottomFaqSub: "AIエージェントが応答と発信を始める前に知っておきたいこと。",
      bottomFaq1q: "AIエージェントは顧客に電話できますか？",
      bottomFaq1a: "はい。承認済み連絡先リストから、ケア、リマインダー、フォローアップの電話をかけられます。",
      bottomFaq2q: "WhatsAppの通話要約はどのように届きますか？",
      bottomFaq2a: "着信・発信の会話ごとに、RoamReadyが結果と次の対応を連携済みWhatsAppへ送ります。",
      bottomFaq3q: "エージェントは何をもとに答えますか？",
      bottomFaq3a: "会社の文書、ウェブサイト、設定情報です。作り話の回答はしません。",
      bottomFaq4q: "対応言語と音声は？",
      bottomFaq4a: "選んだ音声で、複数の言語で発信者と話せます。",
      bottomFaq5q: "発信者が人間を求めたらどうなりますか？",
      bottomFaq5a: "転送設定を使って、チームへ通話を引き継げます。",
      bottomFaq6q: "料金はいくらですか？",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "すべてのFAQを見る →",
      a1: "はい、9時から18時までです。道案内しますか？",
      q2: "担当者につないでください。",
      handoff: "音声サマリー付きでチームへ転送しています…",
      featuresEyebrow: "できること",
      featuresTitle: "小さなサポート回線に必要なすべて",
      f1t: "文書から回答",
      f1p: "製品や会社の文書をアップロードするか、ウェブサイトの重要なページ（サービス、料金、連絡先、規約）をクロールします。エージェントはその知識からのみ答え、分からないときはそう伝えます。",
      f2t: "自然な音声を自由に選択",
      f2p: "エージェント名、挨拶、返答のトーン、言語、ElevenLabsの音声を選べます。発信者は実際の会話のように文の途中で割り込めます。",
      f3t: "人への引き継ぎ可能",
      f3p: "0を押す、担当者を希望する、文書にない質問をする——RoamReadyは短い音声サマリー付きでチームへ転送します。営業時間と留守番電話も含まれます。",
      f4t: "ライブ文字起こしダッシュボード",
      f4p: "発信者ごとに分離されたセッションとマスクされた電話番号で、通話をリアルタイムに追えます。多くの発信者を同時に、完全に分離して対応できます。",
      f5t: "Googleログインで複数ユーザー対応",
      f5p: "各Googleアカウントに専用のプライベート知識ワークスペースが用意されます。管理者は実際の電話で使うシステム知識、ユーザー、通話制御を管理します。",
      f6t: "電話設定を一か所で",
      f6p: "Twilio番号を探して購入し、着信番号を選び、転送、営業時間、タイムゾーン、通話上限、スパムブロック、1日の分数上限を設定できます。",
      howEyebrow: "仕組み",
      howTitle: "文書から電話が鳴るまで3ステップ",
      s1t: "教える",
      s1p: "文書をアップロードするかウェブサイトのURLを貼ります。RoamReadyは重要なページだけをクロールし、編集可能な会社サマリーを作成します。",
      s2t: "番号を取得",
      s2p: "エージェント名、挨拶、トーン、言語、音声を設定し、実際の通話前にダッシュボードで質問をテストします。",
      s3t: "電話に応答",
      s3p: "顧客が番号にかけ、自然に話します。ライブ文字起こしを確認でき、必要なときはRoamReadyが担当者へ転送します。",
      techEyebrow: "技術",
      techTitle: "リアルタイム音声、根拠ある回答",
      techP: "自然な通話のための実績あるリアルタイム基盤、知識に基づく回答、そしてすべての会話をライブで確認できるダッシュボード。",
      techChip1: "リアルタイム通話",
      techChip2: "あなたの文書から回答",
      techChip3: "ライブダッシュボード",
      ctaTitle: "今日ワークスペースを試す",
      ctaP: "Googleでログインし、会社の知識を追加して、エージェントに質問してみてください。",
      footerDashboard: "ダッシュボード",
      footerAffiliate: "アフィリエイト",
      footerProduct: "製品", footerCompany: "会社", footerContact: "連絡先", footerWhatsAppQr: "WhatsAppでチャットするにはスキャン", footerWhatsAppQrAria: "RoamReadyとWhatsAppでチャットするにはスキャン、+1 930 200 6868", footerWhatsAppQrAlt: "+1 930 200 6868 のWhatsApp QRコード",
      footerTagline: "企業向けAI音声コンシェルジュ — 顧客の電話に応答し、ケアコールをかけ、WhatsAppへ要約を送ります。",
      privacy: "プライバシー",
      about: "概要",
      contact: "お問い合わせ",
      faq: "FAQ",
      terms: "利用規約",
      brandTag: "音声コンシェルジュ",
      signIn: "ログイン",
      capabilitiesAria: "着信、発信、WhatsApp要約",
      socialAria: "ソーシャルメディアのRoamReady",
      companyAria: "会社",
      contactEmailLabel: "メール",
      contactPhoneLabel: "電話",
      contactAddressLabel: "住所",
      videoPlayAria: "RoamReadyデモ動画を再生",
      demoVideoTitle: "RoamReadyデモ動画",
      demoComingSoon: "デモ動画は近日公開",
      ogImageAlt: "RoamReady — ビジネスの電話をもう逃さない"
    },
    ko: {
      pageTitle: "AI 리셉셔니스트, 고객 케어 전화 및 WhatsApp 요약 | RoamReady",
      metaDescription: "RoamReady는 중소기업을 위한 AI 음성 에이전트입니다. 회사 지식으로 수신 전화에 답하고, 고객 케어 전화를 걸며, 모든 대화의 요약을 WhatsApp으로 보냅니다. 월 요금 없이 $5부터 충전할 수 있습니다.",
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
      navDemo: "제품",
      navUseCases: "활용 사례",
      navPricing: "요금",
      navFaq: "FAQ",
      heroCtaTry: "$5로 시작",
      heroCtaWatch: "답변 듣기",
      heroTrust: "수신 + 발신 · WhatsApp 요약 · 사람 연결 · 월 요금 없음",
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
      priceTitle: "From $5.",
      priceCredits: "크레딧",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AI 음성 에이전트 · 수신 + 발신 · 24/7",
      heroTitle: "전화를 놓치지 마세요.",
      heroTitle2: "후속 연락도 놓치지 마세요.",
      heroLead: "AI 에이전트가 수신 전화에 답하고, 고객 케어 전화를 걸며, 모든 대화의 명확한 요약을 WhatsApp으로 보냅니다.",
      openLive: "실시간 대시보드 열기",
      liveCall: "실시간 통화",
      liveSub: "말하는 대로 대본이 업데이트됩니다",
      liveTag: "실시간",
      caller: "발신자",
      q1: "일요일에 열려 있나요?",
      agentName: "Romy · AI Agent",
      incomingCall: "수신 전화",
      outboundCall: "고객 케어 발신 전화",
      whatsappSummaryTitle: "WhatsApp 요약 전송됨",
      whatsappSummaryBody: "고객이 금요일 오전 10시 확인 · 다음: 길 안내 전송",
      cap1t: "수신 전화 응답",
      cap1p: "비즈니스 지식으로 24/7 응답합니다.",
      cap2t: "고객에게 전화",
      cap2p: "케어, 알림 및 후속 전화.",
      cap3t: "WhatsApp 요약",
      cap3p: "모든 통화 후 결과와 다음 단계를 알려드립니다.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "자주 묻는 질문",
      bottomFaqSub: "AI 에이전트가 응답과 전화를 시작하기 전에 알아야 할 모든 것.",
      bottomFaq1q: "AI 에이전트가 고객에게 전화할 수 있나요?",
      bottomFaq1a: "네. 승인된 연락처 목록으로 고객 케어, 알림, 후속 전화를 걸 수 있습니다.",
      bottomFaq2q: "WhatsApp 통화 요약은 어떻게 작동하나요?",
      bottomFaq2a: "수신·발신 대화가 끝날 때마다 RoamReady가 결과와 다음 단계를 연결된 WhatsApp으로 보냅니다.",
      bottomFaq3q: "에이전트는 무엇을 근거로 답하나요?",
      bottomFaq3a: "비즈니스 문서, 웹사이트, 설정 정보입니다. 지어낸 답변은 하지 않습니다.",
      bottomFaq4q: "지원 언어와 음성은 무엇인가요?",
      bottomFaq4a: "선택한 음성으로 여러 언어로 통화자와 대화할 수 있습니다.",
      bottomFaq5q: "통화자가 사람을 요청하면 어떻게 되나요?",
      bottomFaq5a: "전달 설정에 따라 팀으로 통화를 넘길 수 있습니다.",
      bottomFaq6q: "비용은 얼마인가요?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "모든 FAQ 보기 →",
      a1: "네, 오전 9시부터 오후 6시까지입니다. 길 안내해 드릴까요?",
      q2: "담당자에게 연결해 주세요.",
      handoff: "음성 요약을 첨부해 팀으로 연결 중…",
      featuresEyebrow: "제공 기능",
      featuresTitle: "작은 지원 회선에 필요한 모든 것",
      f1t: "문서에서 답합니다",
      f1p: "제품 및 회사 문서를 업로드하거나 웹사이트의 중요한 페이지(서비스, 가격, 연락처, 약관)를 크롤링하세요. 에이전트는 그 지식에서만 답하고, 모를 때는 그렇다고 말합니다.",
      f2t: "자연스러운 음성, 직접 선택",
      f2p: "에이전트 이름, 인사말, 답변 어조, 언어, ElevenLabs 음성을 고르세요. 발신자는 실제 대화처럼 문장 중간에 끼어들 수 있습니다.",
      f3t: "사람 연결 준비 완료",
      f3p: "0번을 누르거나, 담당자를 요청하거나, 문서에 없는 질문을 하면 RoamReady가 짧은 음성 요약과 함께 팀으로 연결합니다. 영업시간과 음성사서함도 포함됩니다.",
      f4t: "실시간 대본 대시보드",
      f4p: "발신자별 분리된 세션과 가려진 전화번호로 각 통화를 실시간으로 따라가세요. 많은 발신자를 동시에, 완전히 분리해 처리할 수 있습니다.",
      f5t: "Google 로그인으로 다중 사용자",
      f5p: "모든 Google 계정에 전용 비공개 지식 워크스페이스가 제공됩니다. 관리자는 실제 전화에 쓰이는 시스템 지식, 사용자, 통화 제어를 관리합니다.",
      f6t: "전화 설정을 한곳에서",
      f6p: "Twilio 번호를 찾아 구매하고, 수신 번호를 선택하며, 착신 전환, 영업시간, 시간대, 통화 한도, 스팸 차단, 일일 분 예산을 설정하세요.",
      howEyebrow: "작동 방식",
      howTitle: "문서에서 전화벨까지 세 단계",
      s1t: "가르치기",
      s1p: "문서를 업로드하거나 웹사이트 URL을 붙여넣으세요. RoamReady는 중요한 페이지만 크롤링해 편집 가능한 회사 요약을 만듭니다.",
      s2t: "번호 받기",
      s2p: "에이전트 이름, 인사말, 어조, 언어, 음성을 설정한 뒤 실제 통화 전에 대시보드에서 질문을 테스트하세요.",
      s3t: "전화 응답 완료",
      s3p: "고객이 번호로 전화해 자연스럽게 대화합니다. 실시간 대본을 확인하고, 필요하면 RoamReady가 담당자에게 연결합니다.",
      techEyebrow: "기술",
      techTitle: "실시간 음성, 근거 있는 답변",
      techP: "자연스러운 통화를 위한 검증된 실시간 인프라, 지식에 근거한 답변, 모든 대화를 실시간으로 보는 대시보드.",
      techChip1: "실시간 통화",
      techChip2: "문서에서 답변",
      techChip3: "실시간 대시보드",
      ctaTitle: "오늘 워크스페이스 체험하기",
      ctaP: "Google로 로그인하고, 회사 지식을 추가한 뒤 에이전트에게 질문해 보세요.",
      footerDashboard: "대시보드",
      footerAffiliate: "제휴 프로그램",
      footerProduct: "제품", footerCompany: "회사", footerContact: "연락처", footerWhatsAppQr: "WhatsApp 채팅을 위해 스캔하세요", footerWhatsAppQrAria: "RoamReady와 WhatsApp 채팅을 위해 스캔하세요, +1 930 200 6868", footerWhatsAppQrAlt: "+1 930 200 6868 WhatsApp QR 코드",
      footerTagline: "기업을 위한 AI 음성 컨시어지 — 고객 전화에 답하고, 고객 케어 전화를 걸며, WhatsApp 요약을 보냅니다.",
      privacy: "개인정보",
      about: "소개",
      contact: "문의",
      faq: "FAQ",
      terms: "이용약관",
      brandTag: "음성 컨시어지",
      signIn: "로그인",
      capabilitiesAria: "수신, 발신 및 WhatsApp 요약",
      socialAria: "소셜 미디어의 RoamReady",
      companyAria: "회사",
      contactEmailLabel: "이메일",
      contactPhoneLabel: "전화",
      contactAddressLabel: "주소",
      videoPlayAria: "RoamReady 데모 영상 재생",
      demoVideoTitle: "RoamReady 데모 영상",
      demoComingSoon: "데모 영상 곧 공개",
      ogImageAlt: "RoamReady — 비즈니스 전화를 다시 놓치지 마세요"
    },
    zh: {
      pageTitle: "AI 前台、客户关怀电话与 WhatsApp 摘要 | RoamReady",
      metaDescription: "RoamReady 是面向小型企业的 AI 语音智能体。它根据公司知识接听来电，拨打客户关怀电话，并将每次对话的清晰摘要发送到您的 WhatsApp。无月费，$5 起充值。",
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
      navDemo: "产品",
      navUseCases: "应用场景",
      navPricing: "定价",
      navFaq: "常见问题",
      heroCtaTry: "$5 开始",
      heroCtaWatch: "听它回答",
      heroTrust: "来电 + 外呼 · WhatsApp 摘要 · 转人工 · 无月费",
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
      priceTitle: "From $5.",
      priceCredits: "积分",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AI 语音智能体 · 来电 + 外呼 · 24/7 在线",
      heroTitle: "不再错过任何来电。",
      heroTitle2: "也不错过任何跟进。",
      heroLead: "您的 AI 智能体接听来电、拨打客户关怀电话，并将每次对话的清晰摘要发送到您的 WhatsApp。",
      openLive: "打开实时控制台",
      liveCall: "实时通话",
      liveSub: "转录随说话实时更新",
      liveTag: "实时",
      caller: "致电者",
      q1: "周日营业吗？",
      agentName: "Romy · AI Agent",
      incomingCall: "来电",
      outboundCall: "客户关怀外呼",
      whatsappSummaryTitle: "WhatsApp 摘要已发送",
      whatsappSummaryBody: "客户确认周五上午 10 点 · 下一步：发送路线",
      cap1t: "接听来电",
      cap1p: "根据您的企业知识，24/7 作答。",
      cap2t: "致电您的客户",
      cap2p: "关怀、提醒和跟进电话。",
      cap3t: "WhatsApp 摘要",
      cap3p: "每次通话后告知结果和下一步。",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "常见问题",
      bottomFaqSub: "在 AI 智能体开始接听和拨打电话前，您需要了解的一切。",
      bottomFaq1q: "AI 智能体可以给我的客户打电话吗？",
      bottomFaq1a: "可以。它可以根据您批准的联系人名单拨打客户关怀、提醒和跟进电话。",
      bottomFaq2q: "WhatsApp 通话摘要如何运作？",
      bottomFaq2a: "每次来电或外呼对话后，RoamReady 都会将结果和下一步发送到您已关联的 WhatsApp。",
      bottomFaq3q: "智能体根据什么作答？",
      bottomFaq3a: "根据您的企业文档、网站和设置信息——不会编造答案。",
      bottomFaq4q: "支持哪些语言和语音？",
      bottomFaq4a: "智能体可以使用您选择的语音，以多种语言与来电者交谈。",
      bottomFaq5q: "来电者要求人工时会怎样？",
      bottomFaq5a: "RoamReady 可以按照您的转接设置把通话转给您的团队。",
      bottomFaq6q: "费用是多少？",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "查看所有常见问题 →",
      a1: "是的，上午9点到下午6点。需要路线吗？",
      q2: "请帮我转接人工。",
      handoff: "正在连同语音摘要转接给您的团队…",
      featuresEyebrow: "功能介绍",
      featuresTitle: "小型支持热线所需的一切",
      f1t: "根据您的文档作答",
      f1p: "上传产品和公司文档，或抓取网站的重要页面——服务、价格、联系方式、条款。助手仅根据这些知识作答，不知道时会明确说明。",
      f2t: "自然语音，由您选择",
      f2p: "选择助手名称、问候语、回复语气、语言和 ElevenLabs 语音。致电者可以像真实对话一样中途打断。",
      f3t: "可转人工",
      f3p: "按 0、要求转人工，或提出文档之外的问题——RoamReady 会附上简短语音摘要将通话转给您的团队。包含营业时间和语音信箱。",
      f4t: "实时转录控制台",
      f4p: "实时跟进每通电话，每位致电者有独立会话，电话号码已掩码。可以同时处理多位致电者，完全隔离。",
      f5t: "Google 登录多用户",
      f5p: "每个 Google 账号都有自己的私有知识工作区。管理员管理用于真实电话的系统知识、用户和通话控制。",
      f6t: "一处完成电话设置",
      f6p: "查找并购买 Twilio 号码，选择接听号码，设置转接、营业时间、时区、通话限额、垃圾拦截和每日分钟预算。",
      howEyebrow: "工作原理",
      howTitle: "三步从文档到电话响起",
      s1t: "教它",
      s1p: "上传文档或粘贴网站 URL。RoamReady 只抓取重要页面，并生成可编辑的公司摘要。",
      s2t: "获取号码",
      s2p: "为助手命名，设置问候语、语气、语言和语音——然后在真实通话前在控制台测试问题。",
      s3t: "来电已接听",
      s3p: "客户拨打您的号码并自然交谈。您查看实时转录，需要时 RoamReady 转给人工。",
      techEyebrow: "技术",
      techTitle: "实时语音，有据可依的回答",
      techP: "久经验证的实时基础设施带来自然通话，回答基于您的知识，每次对话都有实时仪表板。",
      techChip1: "实时通话",
      techChip2: "根据您的文档回答",
      techChip3: "实时仪表板",
      ctaTitle: "今天就试用工作区",
      ctaP: "使用 Google 登录，添加公司知识，向助手提问。",
      footerDashboard: "控制台",
      footerAffiliate: "联盟计划",
      footerProduct: "产品", footerCompany: "公司", footerContact: "联系我们", footerWhatsAppQr: "扫码在 WhatsApp 上聊天", footerWhatsAppQrAria: "扫码在 WhatsApp 上与 RoamReady 聊天，+1 930 200 6868", footerWhatsAppQrAlt: "+1 930 200 6868 的 WhatsApp 二维码",
      footerTagline: "面向企业的 AI 语音助手——接听客户来电、拨打客户关怀电话并发送 WhatsApp 摘要。",
      privacy: "隐私",
      about: "关于",
      contact: "联系",
      faq: "FAQ",
      terms: "条款",
      brandTag: "语音礼宾",
      signIn: "登录",
      capabilitiesAria: "呼入、呼出和 WhatsApp 摘要",
      socialAria: "社交媒体上的 RoamReady",
      companyAria: "公司",
      contactEmailLabel: "邮箱",
      contactPhoneLabel: "电话",
      contactAddressLabel: "地址",
      videoPlayAria: "播放 RoamReady 演示视频",
      demoVideoTitle: "RoamReady 演示视频",
      demoComingSoon: "演示视频即将推出",
      ogImageAlt: "RoamReady — 不再错过任何商务来电"
    },
    es: {
      pageTitle: "Recepcionista IA, llamadas de atención al cliente y resúmenes por WhatsApp | RoamReady",
      metaDescription: "RoamReady es un agente de voz con IA para pequeñas empresas. Responde llamadas entrantes desde el conocimiento de tu empresa, realiza llamadas de atención al cliente y envía un resumen claro de cada conversación a tu WhatsApp. Sin cuota mensual, recarga desde $5.",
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
      navDemo: "Producto",
      navUseCases: "Casos de uso",
      navPricing: "Precios",
      navFaq: "FAQ",
      heroCtaTry: "Empieza por $5",
      heroCtaWatch: "Escúchalo responder",
      heroTrust: "Entrantes + salientes · Resúmenes por WhatsApp · Transferencia humana · Sin cuota mensual",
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
      priceTitle: "From $5.",
      priceCredits: "créditos",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AGENTE DE VOZ IA · ENTRANTES + SALIENTES · EN VIVO 24/7",
      heroTitle: "No pierdas ninguna llamada.",
      heroTitle2: "No pierdas ningún seguimiento.",
      heroLead: "Tu agente IA responde llamadas entrantes, realiza llamadas de atención al cliente y envía un resumen claro de cada conversación a tu WhatsApp.",
      openLive: "Abrir el panel en vivo",
      liveCall: "Llamada en vivo",
      liveSub: "La transcripción se actualiza mientras hablan",
      liveTag: "EN VIVO",
      caller: "Persona que llama",
      q1: "¿Abren el domingo?",
      agentName: "Romy · AI Agent",
      incomingCall: "Llamada entrante",
      outboundCall: "Llamada saliente de atención al cliente",
      whatsappSummaryTitle: "Resumen enviado por WhatsApp",
      whatsappSummaryBody: "El cliente confirmó el viernes a las 10:00 · Siguiente: enviar indicaciones",
      cap1t: "Responde llamadas entrantes",
      cap1p: "Desde el conocimiento de tu negocio, 24/7.",
      cap2t: "Llama a tus clientes",
      cap2p: "Atención, recordatorios y seguimiento.",
      cap3t: "Resúmenes en WhatsApp",
      cap3p: "Resultado y siguiente paso después de cada llamada.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "Preguntas frecuentes",
      bottomFaqSub: "Todo lo que necesitas saber antes de que tu agente IA empiece a responder y llamar.",
      bottomFaq1q: "¿Puede el agente IA llamar a mis clientes?",
      bottomFaq1a: "Sí. Puede hacer llamadas de atención, recordatorios y seguimiento desde tu lista de contactos aprobada.",
      bottomFaq2q: "¿Cómo funcionan los resúmenes por WhatsApp?",
      bottomFaq2a: "Después de cada conversación entrante o saliente, RoamReady envía el resultado y el siguiente paso a tu WhatsApp vinculado.",
      bottomFaq3q: "¿Con qué información responde el agente?",
      bottomFaq3a: "Con los documentos, el sitio web y la configuración de tu empresa, sin inventar respuestas.",
      bottomFaq4q: "¿Qué idiomas y voces admite?",
      bottomFaq4a: "El agente puede hablar con las personas en varios idiomas con la voz que elijas.",
      bottomFaq5q: "¿Qué pasa si alguien pide hablar con una persona?",
      bottomFaq5a: "RoamReady puede pasar la llamada a tu equipo según tu configuración de desvío.",
      bottomFaq6q: "¿Cuánto cuesta?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "Ver todas las preguntas frecuentes →",
      a1: "Sí, de 9 a 18 h. ¿Quieres indicaciones?",
      q2: "Por favor, páseme con una persona.",
      handoff: "Transfiriendo a tu equipo con un resumen hablado…",
      featuresEyebrow: "Qué hace",
      featuresTitle: "Todo lo que necesita una línea de soporte pequeña",
      f1t: "Responde desde tus documentos",
      f1p: "Sube documentos de producto y empresa, o rastrea las páginas importantes de tu sitio web: servicios, precios, contacto, términos. El agente responde solo desde ese conocimiento y lo dice cuando no sabe.",
      f2t: "Voz natural, a tu elección",
      f2p: "Elige el nombre del agente, el saludo, el tono de respuesta, el idioma y la voz de ElevenLabs. Quien llama puede interrumpir a mitad de frase, como en una conversación real.",
      f3t: "Transferencia humana lista",
      f3p: "Pulsa 0, pide hablar con una persona o haz una pregunta fuera de los documentos: RoamReady transfiere la llamada a tu equipo con un breve resumen hablado. Incluye horario comercial y buzón de voz.",
      f4t: "Panel con transcripción en vivo",
      f4p: "Sigue cada llamada mientras ocurre, con sesiones separadas por persona y números enmascarados. Se puede atender a muchas personas a la vez, totalmente aisladas.",
      f5t: "Multiusuario con inicio de sesión de Google",
      f5p: "Cada cuenta de Google tiene su propio espacio de conocimiento privado. Los administradores gestionan el conocimiento del sistema usado en llamadas reales, los usuarios y los controles de llamada.",
      f6t: "Configuración telefónica en un solo lugar",
      f6p: "Busca y compra un número de Twilio, elige qué número recibe llamadas y configura desvío, horarios, zonas horarias, límites de llamada, bloqueo de spam y presupuesto diario de minutos.",
      howEyebrow: "Cómo funciona",
      howTitle: "De los documentos a un teléfono que suena en tres pasos",
      s1t: "Enséñale",
      s1p: "Sube documentos o pega la URL de tu sitio web. RoamReady rastrea solo las páginas importantes y crea un resumen editable de la empresa.",
      s2t: "Consigue un número",
      s2p: "Ponle nombre al agente, define saludo, tono, idioma y voz, y prueba preguntas en el panel antes de cualquier llamada real.",
      s3t: "Llamadas atendidas",
      s3p: "Los clientes marcan tu número y hablan con naturalidad. Tú ves la transcripción en vivo y RoamReady transfiere a una persona cuando hace falta.",
      techEyebrow: "Tecnología",
      techTitle: "Voz en tiempo real, respuestas con fundamento",
      techP: "Infraestructura en tiempo real probada para llamadas naturales, respuestas basadas en tu conocimiento y un panel en vivo para cada conversación.",
      techChip1: "Llamadas en tiempo real",
      techChip2: "Responde desde tus documentos",
      techChip3: "Panel en vivo",
      ctaTitle: "Prueba el espacio de trabajo hoy",
      ctaP: "Inicia sesión con Google, añade el conocimiento de tu empresa y haz una pregunta al agente.",
      footerDashboard: "Panel",
      footerAffiliate: "Afiliados",
      footerProduct: "Producto", footerCompany: "Empresa", footerContact: "Contacto", footerWhatsAppQr: "Escanea para chatear en WhatsApp", footerWhatsAppQrAria: "Escanea para chatear con RoamReady en WhatsApp, +1 930 200 6868", footerWhatsAppQrAlt: "Código QR de WhatsApp para +1 930 200 6868",
      footerTagline: "Conserje de voz con IA para empresas: responde llamadas de clientes, realiza llamadas de atención y envía resúmenes por WhatsApp.",
      privacy: "Privacidad",
      about: "Acerca de",
      contact: "Contacto",
      faq: "FAQ",
      terms: "Términos",
      brandTag: "Conserje de voz",
      signIn: "Iniciar sesión",
      capabilitiesAria: "Llamadas entrantes, salientes y resúmenes de WhatsApp",
      socialAria: "RoamReady en redes sociales",
      companyAria: "Empresa",
      contactEmailLabel: "Correo",
      contactPhoneLabel: "Teléfono",
      contactAddressLabel: "Dirección",
      videoPlayAria: "Reproducir video demo de RoamReady",
      demoVideoTitle: "Video demo de RoamReady",
      demoComingSoon: "Video demo próximamente",
      ogImageAlt: "RoamReady — No vuelvas a perder una llamada de negocios"
    },
    fr: {
      pageTitle: "Réceptionniste IA, appels de suivi client et résumés WhatsApp | RoamReady",
      metaDescription: "RoamReady est un agent vocal IA pour les petites entreprises. Il répond aux appels entrants à partir des connaissances de votre entreprise, passe des appels de suivi client et envoie un résumé clair de chaque conversation sur votre WhatsApp. Sans frais mensuels, recharge dès 5 $.",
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
      navDemo: "Produit",
      navUseCases: "Cas d'usage",
      navPricing: "Tarifs",
      navFaq: "FAQ",
      heroCtaTry: "Commencer pour 5 $",
      heroCtaWatch: "Écoutez-le répondre",
      heroTrust: "Entrants + sortants · Résumés WhatsApp · Transfert humain · Sans frais mensuels",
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
      priceTitle: "From $5.",
      priceCredits: "crédits",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AGENT VOCAL IA · ENTRANTS + SORTANTS · EN DIRECT 24/7",
      heroTitle: "Ne manquez aucun appel.",
      heroTitle2: "Ne manquez aucun suivi.",
      heroLead: "Votre agent IA répond aux appels entrants, passe des appels de suivi client et envoie un résumé clair de chaque conversation sur votre WhatsApp.",
      openLive: "Ouvrir le tableau de bord en direct",
      liveCall: "Appel en direct",
      liveSub: "La transcription se met à jour pendant la conversation",
      liveTag: "EN DIRECT",
      caller: "Appelant",
      q1: "Êtes-vous ouvert dimanche ?",
      agentName: "Romy · AI Agent",
      incomingCall: "Appel entrant",
      outboundCall: "Appel sortant de suivi client",
      whatsappSummaryTitle: "Résumé WhatsApp envoyé",
      whatsappSummaryBody: "Le client a confirmé vendredi à 10 h · Ensuite : envoyer l’itinéraire",
      cap1t: "Répond aux appels entrants",
      cap1p: "À partir de vos connaissances métier, 24/7.",
      cap2t: "Appelle vos clients",
      cap2p: "Suivi, rappels et relances.",
      cap3t: "Résumés sur WhatsApp",
      cap3p: "Résultat et prochaine étape après chaque appel.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "Questions fréquentes",
      bottomFaqSub: "Tout ce qu’il faut savoir avant que votre agent IA commence à répondre et à appeler.",
      bottomFaq1q: "L’agent IA peut-il appeler mes clients ?",
      bottomFaq1a: "Oui. Il peut passer des appels de suivi, de rappel et d’accompagnement depuis votre liste de contacts approuvée.",
      bottomFaq2q: "Comment fonctionnent les résumés WhatsApp ?",
      bottomFaq2a: "Après chaque conversation entrante ou sortante, RoamReady envoie le résultat et la prochaine étape sur votre WhatsApp lié.",
      bottomFaq3q: "Sur quoi l’agent s’appuie-t-il pour répondre ?",
      bottomFaq3a: "Sur vos documents, votre site web et vos réglages, sans inventer de réponses.",
      bottomFaq4q: "Quelles langues et voix sont prises en charge ?",
      bottomFaq4a: "L’agent peut parler en plusieurs langues avec la voix que vous choisissez.",
      bottomFaq5q: "Que se passe-t-il si l’appelant demande un humain ?",
      bottomFaq5a: "RoamReady peut transférer l’appel à votre équipe selon vos réglages de transfert.",
      bottomFaq6q: "Combien ça coûte ?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "Voir toutes les questions fréquentes →",
      a1: "Oui, de 9 h à 18 h. Vous voulez l'itinéraire ?",
      q2: "Pouvez-vous me passer une personne, s'il vous plaît ?",
      handoff: "Transfert à votre équipe avec un résumé vocal…",
      featuresEyebrow: "Ce qu'il fait",
      featuresTitle: "Tout ce qu'il faut à une petite ligne d'assistance",
      f1t: "Répond à partir de vos documents",
      f1p: "Téléversez des documents produit et entreprise, ou explorez les pages importantes de votre site — services, tarifs, contact, conditions. L'agent répond uniquement à partir de ces connaissances et le dit quand il ne sait pas.",
      f2t: "Voix naturelle, à votre choix",
      f2p: "Choisissez le nom de l'agent, l'accueil, le ton des réponses, la langue et la voix ElevenLabs. L'appelant peut interrompre en pleine phrase, comme dans une vraie conversation.",
      f3t: "Transfert humain prêt",
      f3p: "Appuyez sur 0, demandez une personne ou posez une question hors des documents : RoamReady transfère l'appel à votre équipe avec un court résumé vocal. Horaires d'ouverture et messagerie vocale inclus.",
      f4t: "Tableau de bord de transcription en direct",
      f4p: "Suivez chaque appel en temps réel, avec des sessions séparées par appelant et des numéros masqués. De nombreux appelants peuvent être traités en même temps, en totale isolation.",
      f5t: "Multi-utilisateur avec connexion Google",
      f5p: "Chaque compte Google dispose de son propre espace de connaissances privé. Les administrateurs gèrent les connaissances système utilisées lors des appels réels, les utilisateurs et les contrôles d'appel.",
      f6t: "Configuration téléphonique en un seul endroit",
      f6p: "Trouvez et achetez un numéro Twilio, choisissez le numéro qui reçoit les appels, définissez transfert, horaires, fuseaux horaires, limites d'appel, blocage des spams et budget quotidien en minutes.",
      howEyebrow: "Comment ça marche",
      howTitle: "Des documents à un téléphone qui sonne en trois étapes",
      s1t: "Apprenez-lui",
      s1p: "Téléversez des documents ou collez l'URL de votre site. RoamReady n'explore que les pages importantes et crée un résumé d'entreprise modifiable.",
      s2t: "Obtenez un numéro",
      s2p: "Nommez l'agent, définissez l'accueil, le ton, la langue et la voix, puis testez des questions dans le tableau de bord avant tout appel réel.",
      s3t: "Appels répondus",
      s3p: "Les clients composent votre numéro et parlent naturellement. Vous suivez la transcription en direct, et RoamReady transfère à une personne si besoin.",
      techEyebrow: "Technologie",
      techTitle: "Voix en temps réel, réponses fondées",
      techP: "Une infrastructure temps réel éprouvée pour des appels naturels, des réponses fondées sur vos connaissances et un tableau de bord en direct pour chaque conversation.",
      techChip1: "Appels en temps réel",
      techChip2: "Répond depuis vos documents",
      techChip3: "Tableau de bord en direct",
      ctaTitle: "Essayez l'espace de travail aujourd'hui",
      ctaP: "Connectez-vous avec Google, ajoutez les connaissances de votre entreprise et posez une question à l'agent.",
      footerDashboard: "Tableau de bord",
      footerAffiliate: "Affiliation",
      footerProduct: "Produit", footerCompany: "Entreprise", footerContact: "Contact", footerWhatsAppQr: "Scannez pour discuter sur WhatsApp", footerWhatsAppQrAria: "Scannez pour discuter avec RoamReady sur WhatsApp, +1 930 200 6868", footerWhatsAppQrAlt: "Code QR WhatsApp pour le +1 930 200 6868",
      footerTagline: "Concierge vocal IA pour les entreprises — répond aux appels clients, passe des appels de suivi et envoie des résumés WhatsApp.",
      privacy: "Confidentialité",
      about: "À propos",
      contact: "Contact",
      faq: "FAQ",
      terms: "Conditions",
      brandTag: "Concierge vocal",
      signIn: "Se connecter",
      capabilitiesAria: "Appels entrants, sortants et résumés WhatsApp",
      socialAria: "RoamReady sur les réseaux sociaux",
      companyAria: "Entreprise",
      contactEmailLabel: "E-mail",
      contactPhoneLabel: "Téléphone",
      contactAddressLabel: "Adresse",
      videoPlayAria: "Lire la vidéo démo RoamReady",
      demoVideoTitle: "Vidéo démo RoamReady",
      demoComingSoon: "Vidéo démo bientôt disponible",
      ogImageAlt: "RoamReady — Ne manquez plus jamais un appel professionnel"
    },
    de: {
      pageTitle: "KI-Empfang, Kundenbetreuungsanrufe und WhatsApp-Zusammenfassungen | RoamReady",
      metaDescription: "RoamReady ist ein KI-Sprachagent für kleine Unternehmen. Er beantwortet eingehende Anrufe aus Ihrem Unternehmenswissen, führt Kundenbetreuungsanrufe und sendet eine klare Zusammenfassung jedes Gesprächs an Ihr WhatsApp. Keine Monatsgebühr, Aufladung ab 5 $.",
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
      navDemo: "Produkt",
      navUseCases: "Anwendungsfälle",
      navPricing: "Preise",
      navFaq: "FAQ",
      heroCtaTry: "Für $5 starten",
      heroCtaWatch: "Antwort anhören",
      heroTrust: "Eingehend + ausgehend · WhatsApp-Zusammenfassungen · Menschliche Übergabe · Keine Monatsgebühr",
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
      priceTitle: "From $5.",
      priceCredits: "Credits",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● KI-SPRACHAGENT · EINGEHEND + AUSGEHEND · LIVE 24/7",
      heroTitle: "Verpassen Sie keinen Anruf.",
      heroTitle2: "Verpassen Sie kein Follow-up.",
      heroLead: "Ihr KI-Agent beantwortet eingehende Anrufe, führt Kundenbetreuungsanrufe und sendet eine klare Zusammenfassung jedes Gesprächs an Ihr WhatsApp.",
      openLive: "Live-Dashboard öffnen",
      liveCall: "Live-Anruf",
      liveSub: "Das Transkript aktualisiert sich beim Sprechen",
      liveTag: "LIVE",
      caller: "Anrufer",
      q1: "Haben Sie sonntags geöffnet?",
      agentName: "Romy · AI Agent",
      incomingCall: "Eingehender Anruf",
      outboundCall: "Ausgehender Kundenbetreuungsanruf",
      whatsappSummaryTitle: "WhatsApp-Zusammenfassung gesendet",
      whatsappSummaryBody: "Kunde bestätigte Freitag 10 Uhr · Nächster Schritt: Wegbeschreibung senden",
      cap1t: "Beantwortet eingehende Anrufe",
      cap1p: "Aus Ihrem Geschäftswissen, rund um die Uhr.",
      cap2t: "Ruft Ihre Kunden an",
      cap2p: "Betreuung, Erinnerungen und Follow-up-Anrufe.",
      cap3t: "Zusammenfassungen per WhatsApp",
      cap3p: "Ergebnis und nächster Schritt nach jedem Anruf.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "Häufige Fragen",
      bottomFaqSub: "Alles, was Sie wissen müssen, bevor Ihr KI-Agent Anrufe annimmt und tätigt.",
      bottomFaq1q: "Kann der KI-Agent meine Kunden anrufen?",
      bottomFaq1a: "Ja. Er kann Kundenbetreuungs-, Erinnerungs- und Folgeanrufe aus Ihrer freigegebenen Kontaktliste tätigen.",
      bottomFaq2q: "Wie funktionieren WhatsApp-Gesprächszusammenfassungen?",
      bottomFaq2a: "Nach jedem eingehenden oder ausgehenden Gespräch sendet RoamReady Ergebnis und nächsten Schritt an Ihr verknüpftes WhatsApp.",
      bottomFaq3q: "Worauf stützt der Agent seine Antworten?",
      bottomFaq3a: "Auf Ihre Unternehmensdokumente, Website und Einrichtung – ohne erfundene Antworten.",
      bottomFaq4q: "Welche Sprachen und Stimmen werden unterstützt?",
      bottomFaq4a: "Der Agent kann in mehreren Sprachen mit der von Ihnen gewählten Stimme sprechen.",
      bottomFaq5q: "Was passiert, wenn ein Anrufer einen Menschen verlangt?",
      bottomFaq5a: "RoamReady kann den Anruf gemäß Ihrer Weiterleitung an Ihr Team übergeben.",
      bottomFaq6q: "Was kostet es?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "Alle häufigen Fragen ansehen →",
      a1: "Ja, 9 bis 18 Uhr. Wegbeschreibung gefällig?",
      q2: "Bitte verbinden Sie mich mit einer Person.",
      handoff: "Weiterleitung an Ihr Team mit gesprochener Zusammenfassung…",
      featuresEyebrow: "Was es kann",
      featuresTitle: "Alles, was eine kleine Support-Hotline braucht",
      f1t: "Antwortet aus Ihren Dokumenten",
      f1p: "Laden Sie Produkt- und Unternehmensdokumente hoch oder durchsuchen Sie die wichtigen Seiten Ihrer Website — Leistungen, Preise, Kontakt, Bedingungen. Der Agent antwortet nur aus diesem Wissen und sagt es, wenn er etwas nicht weiß.",
      f2t: "Natürliche Stimme, Ihre Wahl",
      f2p: "Wählen Sie Agentenname, Begrüßung, Antwortton, Sprache und ElevenLabs-Stimme. Anrufer können mitten im Satz unterbrechen, wie in einem echten Gespräch.",
      f3t: "Menschliche Übergabe bereit",
      f3p: "0 drücken, eine Person verlangen oder eine Frage außerhalb der Dokumente stellen — RoamReady leitet den Anruf mit kurzer gesprochener Zusammenfassung an Ihr Team weiter. Geschäftszeiten und Voicemail inklusive.",
      f4t: "Live-Transkript-Dashboard",
      f4p: "Verfolgen Sie jeden Anruf in Echtzeit, mit getrennten Sitzungen pro Anrufer und maskierten Telefonnummern. Viele Anrufer können gleichzeitig und vollständig isoliert betreut werden.",
      f5t: "Mehrere Nutzer mit Google-Anmeldung",
      f5p: "Jedes Google-Konto erhält einen eigenen privaten Wissensarbeitsbereich. Admins verwalten das Systemwissen für echte Anrufe, Nutzer und Anrufsteuerung.",
      f6t: "Telefoneinrichtung an einem Ort",
      f6p: "Finden und kaufen Sie eine Twilio-Nummer, wählen Sie die Empfangsnummer und stellen Sie Weiterleitung, Zeiten, Zeitzonen, Anruflimits, Spam-Blockierung und ein tägliches Minutenbudget ein.",
      howEyebrow: "So funktioniert es",
      howTitle: "In drei Schritten von Dokumenten zum klingelnden Telefon",
      s1t: "Trainieren",
      s1p: "Laden Sie Dokumente hoch oder fügen Sie Ihre Website-URL ein. RoamReady durchsucht nur die wichtigen Seiten und erstellt eine bearbeitbare Unternehmenszusammenfassung.",
      s2t: "Nummer erhalten",
      s2p: "Benennen Sie den Agenten, legen Sie Begrüßung, Ton, Sprache und Stimme fest — und testen Sie Fragen im Dashboard vor jedem echten Anruf.",
      s3t: "Anrufe beantwortet",
      s3p: "Kunden wählen Ihre Nummer und sprechen ganz natürlich. Sie sehen das Live-Transkript, und RoamReady leitet bei Bedarf an einen Menschen weiter.",
      techEyebrow: "Technologie",
      techTitle: "Echtzeit-Stimme, fundierte Antworten",
      techP: "Bewährte Echtzeit-Infrastruktur für natürliche Anrufe, Antworten auf Basis Ihres Wissens und ein Live-Dashboard für jedes Gespräch.",
      techChip1: "Echtzeit-Anrufe",
      techChip2: "Antwortet aus Ihren Dokumenten",
      techChip3: "Live-Dashboard",
      ctaTitle: "Testen Sie den Arbeitsbereich noch heute",
      ctaP: "Melden Sie sich mit Google an, fügen Sie Ihr Unternehmenswissen hinzu und stellen Sie dem Agenten eine Frage.",
      footerDashboard: "Dashboard",
      footerAffiliate: "Affiliate",
      footerProduct: "Produkt", footerCompany: "Unternehmen", footerContact: "Kontakt", footerWhatsAppQr: "Scannen, um auf WhatsApp zu chatten", footerWhatsAppQrAria: "Scannen, um mit RoamReady auf WhatsApp zu chatten, +1 930 200 6868", footerWhatsAppQrAlt: "WhatsApp-QR-Code für +1 930 200 6868",
      footerTagline: "KI-Sprachconcierge für Unternehmen — beantwortet Kundenanrufe, führt Kundenbetreuungsanrufe und sendet WhatsApp-Zusammenfassungen.",
      privacy: "Datenschutz",
      about: "Über uns",
      contact: "Kontakt",
      faq: "FAQ",
      terms: "AGB",
      brandTag: "Sprach-Concierge",
      signIn: "Anmelden",
      capabilitiesAria: "Eingehende und ausgehende Anrufe sowie WhatsApp-Zusammenfassungen",
      socialAria: "RoamReady in sozialen Medien",
      companyAria: "Unternehmen",
      contactEmailLabel: "E-Mail",
      contactPhoneLabel: "Telefon",
      contactAddressLabel: "Adresse",
      videoPlayAria: "RoamReady-Demovideo abspielen",
      demoVideoTitle: "RoamReady-Demovideo",
      demoComingSoon: "Demovideo kommt bald",
      ogImageAlt: "RoamReady — Verpassen Sie nie wieder einen Geschäftsanruf"
    },
    pt: {
      pageTitle: "Recepcionista IA, chamadas de atendimento e resumos no WhatsApp | RoamReady",
      metaDescription: "O RoamReady é um agente de voz com IA para pequenas empresas. Ele responde chamadas recebidas a partir do conhecimento da sua empresa, faz chamadas de atendimento ao cliente e envia um resumo claro de cada conversa para o seu WhatsApp. Sem mensalidade, recarga a partir de US$ 5.",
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
      navDemo: "Produto",
      navUseCases: "Casos de uso",
      navPricing: "Preços",
      navFaq: "FAQ",
      heroCtaTry: "Comece por $5",
      heroCtaWatch: "Ouça responder",
      heroTrust: "Recebidas + realizadas · Resumos no WhatsApp · Transferência humana · Sem mensalidade",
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
      priceTitle: "From $5.",
      priceCredits: "créditos",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AGENTE DE VOZ IA · RECEBIDAS + REALIZADAS · AO VIVO 24/7",
      heroTitle: "Não perca nenhuma chamada.",
      heroTitle2: "Não perca nenhum acompanhamento.",
      heroLead: "Seu agente de IA responde chamadas recebidas, faz chamadas de atendimento ao cliente e envia um resumo claro de cada conversa para o seu WhatsApp.",
      openLive: "Abrir o painel ao vivo",
      liveCall: "Chamada ao vivo",
      liveSub: "A transcrição é atualizada enquanto falam",
      liveTag: "AO VIVO",
      caller: "Quem liga",
      q1: "Vocês abrem no domingo?",
      agentName: "Romy · AI Agent",
      incomingCall: "Chamada recebida",
      outboundCall: "Chamada de atendimento ao cliente",
      whatsappSummaryTitle: "Resumo enviado no WhatsApp",
      whatsappSummaryBody: "Cliente confirmou sexta às 10h · Próximo: enviar orientações",
      cap1t: "Responde chamadas recebidas",
      cap1p: "A partir do conhecimento do seu negócio, 24/7.",
      cap2t: "Liga para seus clientes",
      cap2p: "Atendimento, lembretes e acompanhamento.",
      cap3t: "Resumos no WhatsApp",
      cap3p: "Resultado e próximo passo após cada chamada.",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "Perguntas frequentes",
      bottomFaqSub: "Tudo o que você precisa saber antes de o agente de IA começar a atender e ligar.",
      bottomFaq1q: "O agente de IA pode ligar para meus clientes?",
      bottomFaq1a: "Sim. Ele pode fazer chamadas de atendimento, lembretes e acompanhamento a partir da sua lista de contatos aprovada.",
      bottomFaq2q: "Como funcionam os resumos no WhatsApp?",
      bottomFaq2a: "Após cada conversa recebida ou realizada, o RoamReady envia o resultado e o próximo passo para seu WhatsApp vinculado.",
      bottomFaq3q: "Com base em quê o agente responde?",
      bottomFaq3a: "Nos documentos, site e configurações da sua empresa — sem inventar respostas.",
      bottomFaq4q: "Quais idiomas e vozes são compatíveis?",
      bottomFaq4a: "O agente pode falar em vários idiomas com a voz que você escolher.",
      bottomFaq5q: "O que acontece quando alguém pede uma pessoa?",
      bottomFaq5a: "O RoamReady pode transferir a chamada para sua equipe conforme seu encaminhamento.",
      bottomFaq6q: "Quanto custa?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "Ver todas as perguntas frequentes →",
      a1: "Sim, das 9h às 18h. Quer direções?",
      q2: "Por favor, me transfira para uma pessoa.",
      handoff: "Transferindo para sua equipe com um resumo falado…",
      featuresEyebrow: "O que ele faz",
      featuresTitle: "Tudo o que uma pequena linha de suporte precisa",
      f1t: "Responde a partir dos seus documentos",
      f1p: "Envie documentos de produtos e da empresa ou rastreie as páginas importantes do seu site — serviços, preços, contato, termos. O agente responde apenas a partir desse conhecimento e avisa quando não sabe.",
      f2t: "Voz natural, você escolhe",
      f2p: "Escolha nome do agente, saudação, tom de resposta, idioma e voz ElevenLabs. Quem liga pode interromper no meio da frase, como numa conversa de verdade.",
      f3t: "Transferência humana pronta",
      f3p: "Pressione 0, peça uma pessoa ou faça uma pergunta fora dos documentos — o RoamReady transfere a chamada para sua equipe com um breve resumo falado. Inclui horário comercial e caixa postal.",
      f4t: "Painel de transcrição ao vivo",
      f4p: "Acompanhe cada chamada enquanto acontece, com sessões separadas por pessoa e números mascarados. Muitas pessoas podem ser atendidas ao mesmo tempo, totalmente isoladas.",
      f5t: "Multiusuário com login do Google",
      f5p: "Cada conta Google tem seu próprio espaço de conhecimento privado. Administradores gerenciam o conhecimento do sistema usado em chamadas reais, usuários e controles de chamada.",
      f6t: "Configuração de telefone em um só lugar",
      f6p: "Encontre e compre um número Twilio, escolha qual número recebe chamadas e defina transferência, horários, fusos, limites de chamada, bloqueio de spam e orçamento diário de minutos.",
      howEyebrow: "Como funciona",
      howTitle: "Dos documentos ao telefone tocando em três passos",
      s1t: "Ensine",
      s1p: "Envie documentos ou cole a URL do seu site. O RoamReady rastreia apenas as páginas importantes e cria um resumo editável da empresa.",
      s2t: "Obtenha um número",
      s2p: "Dê nome ao agente, defina saudação, tom, idioma e voz — e teste perguntas no painel antes de qualquer chamada real.",
      s3t: "Chamadas atendidas",
      s3p: "Clientes ligam para o seu número e conversam naturalmente. Você vê a transcrição ao vivo e o RoamReady transfere para uma pessoa quando necessário.",
      techEyebrow: "Tecnologia",
      techTitle: "Voz em tempo real, respostas fundamentadas",
      techP: "Infraestrutura em tempo real comprovada para chamadas naturais, respostas baseadas no seu conhecimento e um painel ao vivo para cada conversa.",
      techChip1: "Chamadas em tempo real",
      techChip2: "Responde dos seus documentos",
      techChip3: "Painel ao vivo",
      ctaTitle: "Experimente o espaço de trabalho hoje",
      ctaP: "Entre com o Google, adicione o conhecimento da sua empresa e faça uma pergunta ao agente.",
      footerDashboard: "Painel",
      footerAffiliate: "Afiliados",
      footerProduct: "Produto", footerCompany: "Empresa", footerContact: "Contato", footerWhatsAppQr: "Escaneie para conversar no WhatsApp", footerWhatsAppQrAria: "Escaneie para conversar com a RoamReady no WhatsApp, +1 930 200 6868", footerWhatsAppQrAlt: "Código QR do WhatsApp para +1 930 200 6868",
      footerTagline: "Concierge de voz com IA para empresas — responde chamadas de clientes, faz chamadas de atendimento e envia resumos no WhatsApp.",
      privacy: "Privacidade",
      about: "Sobre",
      contact: "Contato",
      faq: "FAQ",
      terms: "Termos",
      brandTag: "Concierge de voz",
      signIn: "Entrar",
      capabilitiesAria: "Chamadas recebidas, realizadas e resumos no WhatsApp",
      socialAria: "RoamReady nas redes sociais",
      companyAria: "Empresa",
      contactEmailLabel: "E-mail",
      contactPhoneLabel: "Telefone",
      contactAddressLabel: "Endereço",
      videoPlayAria: "Reproduzir vídeo de demonstração do RoamReady",
      demoVideoTitle: "Vídeo de demonstração do RoamReady",
      demoComingSoon: "Vídeo de demonstração em breve",
      ogImageAlt: "RoamReady — Nunca mais perca uma chamada de negócios"
    },
    hi: {
      pageTitle: "AI रिसेप्शनिस्ट, ग्राहक देखभाल कॉल और WhatsApp सारांश | RoamReady",
      metaDescription: "RoamReady छोटे व्यवसायों के लिए AI वॉइस एजेंट है। यह आपकी कंपनी के ज्ञान से आने वाली कॉल का जवाब देता है, ग्राहक देखभाल कॉल करता है और हर बातचीत का स्पष्ट सारांश आपके WhatsApp पर भेजता है। कोई मासिक शुल्क नहीं, $5 से टॉप-अप करें।",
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
      navDemo: "उत्पाद",
      navUseCases: "उपयोग के मामले",
      navPricing: "कीमत",
      navFaq: "FAQ",
      heroCtaTry: "$5 से शुरू करें",
      heroCtaWatch: "उत्तर सुनें",
      heroTrust: "आने वाली + जाने वाली कॉल · WhatsApp सारांश · मानव हैंडऑफ · कोई मासिक शुल्क नहीं",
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
      priceTitle: "From $5.",
      priceCredits: "क्रेडिट",
      pricePerMin: "Pay per minute. No monthly fee.",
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
      heroEyebrow: "● AI वॉइस एजेंट · आने वाली + जाने वाली कॉल · LIVE 24/7",
      heroTitle: "कोई कॉल न चूकें।",
      heroTitle2: "कोई फ़ॉलो-अप न चूकें।",
      heroLead: "आपका AI एजेंट आने वाली कॉल का जवाब देता है, ग्राहक देखभाल कॉल करता है और हर बातचीत का स्पष्ट सारांश आपके WhatsApp पर भेजता है।",
      openLive: "लाइव डैशबोर्ड खोलें",
      liveCall: "लाइव कॉल",
      liveSub: "बोलते समय ट्रांसक्रिप्ट अपडेट होता है",
      liveTag: "लाइव",
      caller: "कॉलर",
      q1: "क्या आप रविवार को खुले हैं?",
      agentName: "Romy · AI Agent",
      incomingCall: "आने वाली कॉल",
      outboundCall: "ग्राहक देखभाल आउटबाउंड कॉल",
      whatsappSummaryTitle: "WhatsApp सारांश भेजा गया",
      whatsappSummaryBody: "ग्राहक ने शुक्रवार सुबह 10 बजे की पुष्टि की · अगला: दिशा-निर्देश भेजें",
      cap1t: "आने वाली कॉल का जवाब",
      cap1p: "आपके व्यवसाय ज्ञान से, 24/7।",
      cap2t: "आपके ग्राहकों को कॉल",
      cap2p: "देखभाल, रिमाइंडर और फ़ॉलो-अप कॉल।",
      cap3t: "WhatsApp पर सारांश",
      cap3p: "हर कॉल के बाद परिणाम और अगला कदम।",
      bottomFaqEyebrow: "FAQ",
      bottomFaqTitle: "अक्सर पूछे जाने वाले सवाल",
      bottomFaqSub: "AI एजेंट के जवाब देने और कॉल करने से पहले जानने योग्य सब कुछ।",
      bottomFaq1q: "क्या AI एजेंट मेरे ग्राहकों को कॉल कर सकता है?",
      bottomFaq1a: "हाँ। यह आपकी स्वीकृत संपर्क सूची से ग्राहक देखभाल, रिमाइंडर और फॉलो-अप कॉल कर सकता है।",
      bottomFaq2q: "WhatsApp कॉल सारांश कैसे काम करते हैं?",
      bottomFaq2a: "हर आने वाली या जाने वाली बातचीत के बाद RoamReady परिणाम और अगला कदम आपके जुड़े WhatsApp पर भेजता है।",
      bottomFaq3q: "एजेंट किस आधार पर जवाब देता है?",
      bottomFaq3a: "आपके व्यवसाय दस्तावेज़, वेबसाइट और सेटअप जानकारी के आधार पर — बनाए हुए जवाब नहीं।",
      bottomFaq4q: "कौन सी भाषाएँ और आवाज़ें समर्थित हैं?",
      bottomFaq4a: "एजेंट आपकी चुनी आवाज़ में कई भाषाओं में कॉलर से बात कर सकता है।",
      bottomFaq5q: "कॉलर इंसान से बात माँगे तो क्या होता है?",
      bottomFaq5a: "RoamReady आपकी फ़ॉरवर्डिंग सेटिंग के अनुसार कॉल आपकी टीम को दे सकता है।",
      bottomFaq6q: "इसकी लागत कितनी है?",
      bottomFaq6a: "From $5. Pay per minute. No monthly fee.",
      bottomFaqViewAll: "सभी अक्सर पूछे सवाल देखें →",
      a1: "हाँ, सुबह 9 से शाम 6 बजे तक। दिशा चाहिए?",
      q2: "कृपया मुझे किसी व्यक्ति से जोड़ दीजिए।",
      handoff: "बोले गए सारांश के साथ आपकी टीम को ट्रांसफ़र कर रहे हैं…",
      featuresEyebrow: "यह क्या करता है",
      featuresTitle: "एक छोटी सपोर्ट लाइन को जो कुछ चाहिए",
      f1t: "आपके दस्तावेज़ों से जवाब",
      f1p: "उत्पाद और कंपनी के दस्तावेज़ अपलोड करें, या अपनी वेबसाइट के महत्वपूर्ण पेज क्रॉल करें — सेवाएँ, कीमत, संपर्क, शर्तें। एजेंट केवल उसी ज्ञान से जवाब देता है और न जानने पर बता देता है।",
      f2t: "प्राकृतिक आवाज़, आपकी पसंद",
      f2p: "एजेंट का नाम, अभिवादन, जवाब का लहजा, भाषा और ElevenLabs आवाज़ चुनें। कॉलर असली बातचीत की तरह वाक्य के बीच में टोक सकते हैं।",
      f3t: "मानव हैंडऑफ तैयार",
      f3p: "0 दबाएँ, व्यक्ति से बात माँगें, या दस्तावेज़ों से बाहर का सवाल पूछें — RoamReady छोटे बोले गए सारांश के साथ कॉल आपकी टीम को ट्रांसफ़र करता है। कार्य समय और वॉइसमेल शामिल हैं।",
      f4t: "लाइव ट्रांसक्रिप्ट डैशबोर्ड",
      f4p: "हर कॉल को होते हुए देखें, हर कॉलर के लिए अलग सत्र और छिपे हुए फ़ोन नंबरों के साथ। कई कॉलरों को एक साथ, पूरी तरह अलग-अलग संभाला जा सकता है।",
      f5t: "Google साइन-इन के साथ मल्टी-यूज़र",
      f5p: "हर Google खाते को अपना निजी ज्ञान वर्कस्पेस मिलता है। एडमिन असली फ़ोन कॉल में इस्तेमाल होने वाले सिस्टम ज्ञान, उपयोगकर्ताओं और कॉल नियंत्रणों का प्रबंधन करते हैं।",
      f6t: "फ़ोन सेटअप एक ही जगह",
      f6p: "Twilio नंबर खोजें और खरीदें, चुनें कि कौन-सा नंबर कॉल लेगा, और ट्रांसफ़र, समय, टाइमज़ोन, कॉल सीमाएँ, स्पैम ब्लॉकिंग व दैनिक मिनट बजट सेट करें।",
      howEyebrow: "यह कैसे काम करता है",
      howTitle: "दस्तावेज़ों से बजते फ़ोन तक तीन कदमों में",
      s1t: "सिखाएँ",
      s1p: "दस्तावेज़ अपलोड करें या अपनी वेबसाइट का URL चिपकाएँ। RoamReady केवल महत्वपूर्ण पेज क्रॉल करता है और संपादन योग्य कंपनी सारांश बनाता है।",
      s2t: "नंबर लें",
      s2p: "एजेंट का नाम रखें, अभिवादन, लहजा, भाषा और आवाज़ सेट करें — फिर किसी असली कॉल से पहले डैशबोर्ड में सवाल आज़माएँ।",
      s3t: "कॉल का उत्तर",
      s3p: "ग्राहक आपके नंबर पर कॉल करके स्वाभाविक रूप से बात करते हैं। आप लाइव ट्रांसक्रिप्ट देखते हैं, और ज़रूरत पड़ने पर RoamReady इंसान को ट्रांसफ़र करता है।",
      techEyebrow: "तकनीक",
      techTitle: "रीयल-टाइम आवाज़, आधारित उत्तर",
      techP: "प्राकृतिक कॉल के लिए सिद्ध रीयल-टाइम इंफ्रास्ट्रक्चर, आपके ज्ञान पर आधारित उत्तर और हर बातचीत के लिए लाइव डैशबोर्ड।",
      techChip1: "रीयल-टाइम कॉल",
      techChip2: "आपके दस्तावेज़ों से उत्तर",
      techChip3: "लाइव डैशबोर्ड",
      ctaTitle: "आज ही वर्कस्पेस आज़माएँ",
      ctaP: "Google से साइन इन करें, अपनी कंपनी का ज्ञान जोड़ें और एजेंट से सवाल पूछें।",
      footerDashboard: "डैशबोर्ड",
      footerAffiliate: "एफिलिएट",
      footerProduct: "उत्पाद", footerCompany: "कंपनी", footerContact: "संपर्क", footerWhatsAppQr: "WhatsApp पर चैट करने के लिए स्कैन करें", footerWhatsAppQrAria: "RoamReady से WhatsApp पर चैट करने के लिए स्कैन करें, +1 930 200 6868", footerWhatsAppQrAlt: "+1 930 200 6868 के लिए WhatsApp QR कोड",
      footerTagline: "व्यवसायों के लिए AI वॉइस कंसीयर्ज — ग्राहक कॉल का जवाब देता है, ग्राहक देखभाल कॉल करता है और WhatsApp सारांश भेजता है।",
      privacy: "गोपनीयता",
      about: "परिचय",
      contact: "संपर्क",
      faq: "FAQ",
      terms: "शर्तें",
      brandTag: "वॉइस कंसीयर्ज",
      signIn: "साइन इन करें",
      capabilitiesAria: "इनबाउंड, आउटबाउंड और WhatsApp सारांश",
      socialAria: "सोशल मीडिया पर RoamReady",
      companyAria: "कंपनी",
      contactEmailLabel: "ईमेल",
      contactPhoneLabel: "फ़ोन",
      contactAddressLabel: "पता",
      videoPlayAria: "RoamReady डेमो वीडियो चलाएँ",
      demoVideoTitle: "RoamReady डेमो वीडियो",
      demoComingSoon: "डेमो वीडियो जल्द आ रहा है",
      ogImageAlt: "RoamReady — अब कोई व्यावसायिक कॉल न छूटे"
    }
  };

  var toggle = document.getElementById("home-lang-toggle");
  var menu = document.getElementById("home-lang-menu");
  var label = document.getElementById("home-lang-label");
  var items = Array.prototype.slice.call(
    document.querySelectorAll("button[data-home-lang]")
  );
  var currentLang = "en";

  var SUPPORTED_LANGS = ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"];

  /* Map one BCP-47 tag (vi-VN, zh-Hant, pt-BR, ...) to a supported
     homepage language, or null when unsupported. */
  function mapBrowserLanguage(value) {
    if (!value) return null;
    var code = String(value).trim().toLowerCase().split(/[-_]/)[0];
    return SUPPORTED_LANGS.indexOf(code) !== -1 ? code : null;
  }

  function detectBrowserLanguage(languages) {
    var list = languages && languages.length ? languages : [];
    for (var i = 0; i < list.length; i++) {
      var mapped = mapBrowserLanguage(list[i]);
      if (mapped) return mapped;
    }
    return "en";
  }

  function normalizeLang(value) {
    return mapBrowserLanguage(value) || "en";
  }

  /* Priority: (1) the language the user already chose/saved — on the
     homepage or in the dashboard, same localStorage key — always
     wins; (2) first visit: auto-detect from the browser and save it
     so later visits are stable; manual picker choices overwrite. */
  function initialLanguage() {
    var early = mapBrowserLanguage(window.__roamreadyHomeLang);
    if (early) return early;
    var stored = null;
    try { stored = mapBrowserLanguage(window.localStorage.getItem(STORAGE_KEY)); } catch (err) {}
    if (stored) return stored;
    var detected = detectBrowserLanguage(
      (navigator.languages && navigator.languages.length)
        ? navigator.languages
        : [navigator.language]
    );
    storeLang(detected);
    return detected;
  }

  function readStoredLang() {
    return initialLanguage();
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
    [["meta[property=\"og:title\"]", dict.pageTitle || fallback.pageTitle],
     ["meta[name=\"twitter:title\"]", dict.pageTitle || fallback.pageTitle],
     ["meta[property=\"og:description\"]", dict.metaDescription || fallback.metaDescription],
     ["meta[name=\"twitter:description\"]", dict.metaDescription || fallback.metaDescription],
     ["meta[property=\"og:image:alt\"]", dict.ogImageAlt || fallback.ogImageAlt]
    ].forEach(function (pair) {
      var el = document.querySelector(pair[0]);
      if (el && pair[1]) el.setAttribute("content", pair[1]);
    });

    var nodes = document.querySelectorAll("[data-home-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-home-i18n");
      var text = dict[key] != null ? dict[key] : fallback[key];
      if (text != null) nodes[i].textContent = text;
    }

    /* Translated attributes: aria-label / title / placeholder / alt. */
    [["data-home-i18n-aria", "aria-label"],
     ["data-home-i18n-title", "title"],
     ["data-home-i18n-placeholder", "placeholder"],
     ["data-home-i18n-alt", "alt"]
    ].forEach(function (pair) {
      var attrNodes = document.querySelectorAll("[" + pair[0] + "]");
      for (var j = 0; j < attrNodes.length; j++) {
        var attrKey = attrNodes[j].getAttribute(pair[0]);
        var attrText = dict[attrKey] != null ? dict[attrKey] : fallback[attrKey];
        if (attrText != null) attrNodes[j].setAttribute(pair[1], attrText);
      }
    });
    var copyright = document.getElementById("footer-copyright");
    if (copyright) {
      copyright.textContent = "© 2026 RoamReady · " + (dict.brandTag || fallback.brandTag);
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
    var callCard = document.querySelector(".agent-console");
    if (callCard) callCard.setAttribute("aria-label", dict.exampleAria || fallback.exampleAria);
    var footerNav = document.querySelector("footer nav");
    if (footerNav) footerNav.setAttribute("aria-label", dict.footerAria || fallback.footerAria);

    if (typeof updateChatLabels === "function" &&
        typeof chatToggle !== "undefined" && chatToggle) updateChatLabels();
    if (typeof syncLoginButtons === "function" &&
        typeof loginButtons !== "undefined" && loginButtons) syncLoginButtons();
    document.documentElement.setAttribute("data-home-ready", "1");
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
      var next = mapBrowserLanguage(event.newValue);
      if (next) applyLanguage(next);
      else applyLanguage(initialLanguage());
    } else if (event.key === null) {
      applyLanguage(initialLanguage());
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
      // Only the Sign in link relabels; "Start for $5" CTAs keep their label.
      if (btn.classList.contains("nav-signin")) {
        var dict = I18N[currentLang] || I18N.en;
        btn.textContent = signedIn
          ? (dict.footerDashboard || "Dashboard")
          : (dict.signIn || "Sign in");
      }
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
    en: { open: "Chat", callAria: "Call", callCopied: "Copied %s — please call from your phone.", openAria: "Chat with RoamReady", title: "RoamReady assistant", subtitle: "Ask about RoamReady", close: "Close chat", placeholder: "Ask about RoamReady…", send: "Send message", inputLabel: "Your message", greeting: "Hi! I can explain how RoamReady answers phone calls from your company knowledge. What would you like to know?", thinking: "Thinking…", error: "Sorry, chat is unavailable right now. Please try again, or click Login to try the workspace.", rate: "Too many messages. Please wait a minute and try again.", newChat: "New chat", emailTitle: "Continue chatting", emailNote: "You've used your 3 free messages. Enter your email to keep chatting — we'll only use it to follow up about RoamReady.", emailLabel: "Email address", emailSubmit: "Continue", emailInvalid: "Please enter a valid email address.", emailThanks: "Thanks! You can keep chatting now.", emailError: "Sorry, we couldn't save your email. Please try again.", suggestions: ["How does RoamReady work?", "Can it forward calls to a person?", "How do I try it?"] },
    vi: { open: "Chat", callAria: "Gọi", callCopied: "Đã copy số %s — anh/chị gọi từ điện thoại nhé.", openAria: "Chat với RoamReady", title: "Trợ lý RoamReady", subtitle: "Hỏi về RoamReady", close: "Đóng chat", placeholder: "Hỏi về RoamReady…", send: "Gửi tin nhắn", inputLabel: "Tin nhắn của bạn", greeting: "Chào anh/chị! Em có thể giải thích cách RoamReady trả lời cuộc gọi từ kiến thức doanh nghiệp. Anh/chị muốn biết điều gì ạ?", thinking: "Đang trả lời…", error: "Xin lỗi, chat đang tạm thời không dùng được. Anh/chị thử lại, hoặc bấm Login để dùng thử không gian làm việc.", rate: "Anh/chị gửi hơi nhanh. Chờ một phút rồi thử lại giúp em nhé.", newChat: "Chat mới", emailTitle: "Tiếp tục trò chuyện", emailNote: "Anh/chị đã dùng hết 3 tin nhắn miễn phí. Nhập email để chat tiếp nhé — RoamReady chỉ dùng email để liên hệ lại về sản phẩm.", emailLabel: "Địa chỉ email", emailSubmit: "Tiếp tục", emailInvalid: "Anh/chị nhập email hợp lệ giúp em nhé.", emailThanks: "Cảm ơn anh/chị! Giờ mình chat tiếp được rồi ạ.", emailError: "Xin lỗi, em chưa lưu được email. Anh/chị thử lại giúp em nhé.", suggestions: ["RoamReady hoạt động thế nào?", "Có chuyển cuộc gọi cho nhân viên không?", "Dùng thử bằng cách nào?"] },
    ja: { open: "チャット", callAria: "電話", callCopied: "%s をコピーしました。お電話からおかけください。", openAria: "RoamReadyとチャット", title: "RoamReadyアシスタント", subtitle: "RoamReadyについて質問", close: "チャットを閉じる", placeholder: "RoamReadyについて質問…", send: "メッセージを送信", inputLabel: "あなたのメッセージ", greeting: "こんにちは！RoamReadyが会社の知識から電話に応答する仕組みをご説明できます。何をお知りになりたいですか？", thinking: "考え中…", error: "申し訳ありません。現在チャットを利用できません。もう一度お試しいただくか、Loginからワークスペースをお試しください。", rate: "メッセージが多すぎます。1分待ってからもう一度お試しください。", newChat: "新しいチャット", emailTitle: "チャットを続ける", emailNote: "無料メッセージ3件を使い切りました。続けるにはメールアドレスを入力してください。RoamReadyのご連絡にのみ使用します。", emailLabel: "メールアドレス", emailSubmit: "続ける", emailInvalid: "有効なメールアドレスを入力してください。", emailThanks: "ありがとうございます！チャットを続けられます。", emailError: "メールを保存できませんでした。もう一度お試しください。", suggestions: ["RoamReadyの仕組みは？", "担当者へ転送できますか？", "どうやって試せますか？"] },
    ko: { open: "채팅", callAria: "전화", callCopied: "%s 번호를 복사했습니다. 휴대폰에서 전화해 주세요.", openAria: "RoamReady와 채팅", title: "RoamReady 도우미", subtitle: "RoamReady에 대해 질문하세요", close: "채팅 닫기", placeholder: "RoamReady에 대해 질문…", send: "메시지 보내기", inputLabel: "메시지", greeting: "안녕하세요! RoamReady가 회사 지식으로 전화에 답하는 방식을 설명해 드릴 수 있습니다. 무엇이 궁금하신가요?", thinking: "생각 중…", error: "죄송합니다. 지금은 채팅을 사용할 수 없습니다. 다시 시도하거나 Login을 눌러 워크스페이스를 체험해 보세요.", rate: "메시지가 너무 많습니다. 1분 뒤 다시 시도해 주세요.", newChat: "새 채팅", emailTitle: "채팅 계속하기", emailNote: "무료 메시지 3개를 모두 사용했습니다. 계속 채팅하려면 이메일을 입력해 주세요. RoamReady 연락에만 사용합니다.", emailLabel: "이메일 주소", emailSubmit: "계속", emailInvalid: "유효한 이메일 주소를 입력해 주세요.", emailThanks: "감사합니다! 이제 계속 채팅할 수 있습니다.", emailError: "이메일을 저장하지 못했습니다. 다시 시도해 주세요.", suggestions: ["RoamReady는 어떻게 작동하나요?", "담당자에게 연결할 수 있나요?", "어떻게 체험하나요?"] },
    zh: { open: "聊天", callAria: "致电", callCopied: "已复制 %s — 请用您的电话拨打。", openAria: "与 RoamReady 聊天", title: "RoamReady 助手", subtitle: "询问 RoamReady", close: "关闭聊天", placeholder: "询问 RoamReady…", send: "发送消息", inputLabel: "您的消息", greeting: "您好！我可以介绍 RoamReady 如何根据公司知识接听电话。您想了解什么？", thinking: "思考中…", error: "抱歉，聊天暂时不可用。请重试，或点击 Login 试用工作区。", rate: "消息太多了。请等一分钟再试。", newChat: "新聊天", emailTitle: "继续聊天", emailNote: "您已用完 3 条免费消息。请输入邮箱继续聊天——我们只会用它联系您了解 RoamReady。", emailLabel: "邮箱地址", emailSubmit: "继续", emailInvalid: "请输入有效的邮箱地址。", emailThanks: "谢谢！现在可以继续聊天了。", emailError: "抱歉，未能保存您的邮箱，请重试。", suggestions: ["RoamReady 如何工作？", "能转接人工吗？", "如何试用？"] },
    es: { open: "Chat", callAria: "Llamar", callCopied: "Copiado %s — llama desde tu teléfono.", openAria: "Chatear con RoamReady", title: "Asistente de RoamReady", subtitle: "Pregunta sobre RoamReady", close: "Cerrar chat", placeholder: "Pregunta sobre RoamReady…", send: "Enviar mensaje", inputLabel: "Tu mensaje", greeting: "¡Hola! Puedo explicarte cómo RoamReady responde llamadas desde el conocimiento de tu empresa. ¿Qué quieres saber?", thinking: "Pensando…", error: "Lo siento, el chat no está disponible ahora. Inténtalo de nuevo o pulsa Login para probar el espacio de trabajo.", rate: "Demasiados mensajes. Espera un minuto e inténtalo de nuevo.", newChat: "Nuevo chat", emailTitle: "Seguir chateando", emailNote: "Ya usaste tus 3 mensajes gratis. Ingresa tu correo para seguir chateando; solo lo usaremos para contactarte sobre RoamReady.", emailLabel: "Correo electrónico", emailSubmit: "Continuar", emailInvalid: "Ingresa un correo válido.", emailThanks: "¡Gracias! Ya puedes seguir chateando.", emailError: "No pudimos guardar tu correo. Inténtalo de nuevo.", suggestions: ["¿Cómo funciona RoamReady?", "¿Puede transferir a una persona?", "¿Cómo lo pruebo?"] },
    fr: { open: "Chat", callAria: "Appeler", callCopied: "%s copié — appelez depuis votre téléphone.", openAria: "Discuter avec RoamReady", title: "Assistant RoamReady", subtitle: "Posez vos questions sur RoamReady", close: "Fermer le chat", placeholder: "Posez une question sur RoamReady…", send: "Envoyer le message", inputLabel: "Votre message", greeting: "Bonjour ! Je peux expliquer comment RoamReady répond aux appels à partir des connaissances de votre entreprise. Que souhaitez-vous savoir ?", thinking: "Réflexion…", error: "Désolé, le chat est indisponible pour le moment. Réessayez ou cliquez sur Login pour essayer l'espace de travail.", rate: "Trop de messages. Attendez une minute puis réessayez.", newChat: "Nouveau chat", emailTitle: "Continuer la discussion", emailNote: "Vous avez utilisé vos 3 messages gratuits. Entrez votre e-mail pour continuer ; nous l'utiliserons uniquement pour vous recontacter au sujet de RoamReady.", emailLabel: "Adresse e-mail", emailSubmit: "Continuer", emailInvalid: "Veuillez entrer une adresse e-mail valide.", emailThanks: "Merci ! Vous pouvez continuer la discussion.", emailError: "Impossible d'enregistrer votre e-mail. Réessayez.", suggestions: ["Comment fonctionne RoamReady ?", "Peut-il transférer à une personne ?", "Comment l'essayer ?"] },
    de: { open: "Chat", callAria: "Anrufen", callCopied: "%s kopiert — bitte rufen Sie von Ihrem Telefon an.", openAria: "Mit RoamReady chatten", title: "RoamReady-Assistent", subtitle: "Fragen zu RoamReady", close: "Chat schließen", placeholder: "Frage zu RoamReady…", send: "Nachricht senden", inputLabel: "Ihre Nachricht", greeting: "Hallo! Ich kann erklären, wie RoamReady Anrufe aus Ihrem Unternehmenswissen beantwortet. Was möchten Sie wissen?", thinking: "Denke nach…", error: "Entschuldigung, der Chat ist gerade nicht verfügbar. Bitte erneut versuchen oder per Login den Arbeitsbereich testen.", rate: "Zu viele Nachrichten. Bitte eine Minute warten und erneut versuchen.", newChat: "Neuer Chat", emailTitle: "Weiter chatten", emailNote: "Sie haben Ihre 3 kostenlosen Nachrichten verbraucht. Geben Sie Ihre E-Mail ein, um weiter zu chatten – wir nutzen sie nur für Rückfragen zu RoamReady.", emailLabel: "E-Mail-Adresse", emailSubmit: "Weiter", emailInvalid: "Bitte geben Sie eine gültige E-Mail-Adresse ein.", emailThanks: "Danke! Sie können jetzt weiter chatten.", emailError: "Ihre E-Mail konnte nicht gespeichert werden. Bitte erneut versuchen.", suggestions: ["Wie funktioniert RoamReady?", "Kann es an eine Person weiterleiten?", "Wie kann ich es testen?"] },
    pt: { open: "Chat", callAria: "Ligar", callCopied: "Copiado %s — ligue do seu telefone.", openAria: "Conversar com o RoamReady", title: "Assistente RoamReady", subtitle: "Pergunte sobre o RoamReady", close: "Fechar chat", placeholder: "Pergunte sobre o RoamReady…", send: "Enviar mensagem", inputLabel: "Sua mensagem", greeting: "Olá! Posso explicar como o RoamReady responde chamadas a partir do conhecimento da sua empresa. O que você quer saber?", thinking: "Pensando…", error: "Desculpe, o chat está indisponível agora. Tente de novo ou clique em Login para experimentar o espaço de trabalho.", rate: "Mensagens demais. Aguarde um minuto e tente de novo.", newChat: "Novo chat", emailTitle: "Continuar conversando", emailNote: "Você usou suas 3 mensagens gratuitas. Informe seu e-mail para continuar; usaremos apenas para falar sobre o RoamReady.", emailLabel: "Endereço de e-mail", emailSubmit: "Continuar", emailInvalid: "Informe um e-mail válido.", emailThanks: "Obrigado! Agora você pode continuar conversando.", emailError: "Não foi possível salvar seu e-mail. Tente de novo.", suggestions: ["Como o RoamReady funciona?", "Ele transfere para uma pessoa?", "Como experimento?"] },
    hi: { open: "चैट", callAria: "कॉल करें", callCopied: "%s कॉपी हो गया — कृपया अपने फ़ोन से कॉल करें।", openAria: "RoamReady से चैट करें", title: "RoamReady सहायक", subtitle: "RoamReady के बारे में पूछें", close: "चैट बंद करें", placeholder: "RoamReady के बारे में पूछें…", send: "संदेश भेजें", inputLabel: "आपका संदेश", greeting: "नमस्ते! मैं बता सकता हूँ कि RoamReady आपकी कंपनी के ज्ञान से फ़ोन कॉल का जवाब कैसे देता है। आप क्या जानना चाहेंगे?", thinking: "सोच रहा हूँ…", error: "क्षमा करें, चैट अभी उपलब्ध नहीं है। फिर कोशिश करें या Login दबाकर वर्कस्पेस आज़माएँ।", rate: "बहुत ज़्यादा संदेश। एक मिनट रुककर फिर कोशिश करें।", newChat: "नई चैट", emailTitle: "चैट जारी रखें", emailNote: "आप अपने 3 मुफ़्त संदेश उपयोग कर चुके हैं। चैट जारी रखने के लिए अपना ईमेल दर्ज करें — हम इसका उपयोग केवल RoamReady के बारे में संपर्क के लिए करेंगे।", emailLabel: "ईमेल पता", emailSubmit: "जारी रखें", emailInvalid: "कृपया एक मान्य ईमेल पता दर्ज करें।", emailThanks: "धन्यवाद! अब आप चैट जारी रख सकते हैं।", emailError: "आपका ईमेल सहेजा नहीं जा सका। कृपया फिर कोशिश करें।", suggestions: ["RoamReady कैसे काम करता है?", "क्या यह इंसान को ट्रांसफ़र करता है?", "मैं इसे कैसे आज़माऊँ?"] }
  };
  var callBtn = document.getElementById("home-call-btn");
  var callNumber = document.getElementById("home-call-number");
  var callPhone = "+17473468686";
  function formatCallNumber(number) {
    var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(number || "");
    return m ? "+1 " + m[1] + " " + m[2] + " " + m[3] : (number || "");
  }
  function syncCallButton() {
    if (!callBtn) return;
    if (callNumber) callNumber.textContent = formatCallNumber(callPhone);
    callBtn.setAttribute("href", "tel:" + callPhone);
    callBtn.setAttribute("aria-label",
      (chatDict().callAria || "Call") + " " + formatCallNumber(callPhone));
  }
  /* Admin config (Setting > Call): show/hide + which number. */
  fetch("/api/home-call", { credentials: "same-origin" })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var cfg = data && data.callButton;
      if (!cfg || !callBtn) return;
      if (cfg.number) callPhone = cfg.number;
      callBtn.hidden = cfg.enabled === false;
      syncCallButton();
    })
    .catch(function () { /* keep the default hotline button */ });
  /* Desktop browsers often have no tel: handler (Windows Chrome
     without a phone app) and log "scheme does not have a registered
     handler". On fine-pointer devices, copy the number instead;
     touch devices keep the real tel: call. */
  if (callBtn) {
    callBtn.addEventListener("click", function (event) {
      var coarse = window.matchMedia &&
        window.matchMedia("(pointer: coarse)").matches;
      if (coarse) return;
      event.preventDefault();
      var done = function () {
        var toast = document.getElementById("home-call-toast");
        if (!toast) {
          toast = document.createElement("div");
          toast.id = "home-call-toast";
          toast.className = "home-call-toast";
          toast.setAttribute("role", "status");
          toast.setAttribute("aria-live", "polite");
          document.body.appendChild(toast);
        }
        toast.textContent = (chatDict().callCopied ||
          "Copied %s — please call from your phone.")
          .replace("%s", formatCallNumber(callPhone));
        toast.hidden = false;
        window.clearTimeout(toast._hideTimer);
        toast._hideTimer = window.setTimeout(function () {
          toast.hidden = true;
        }, 3500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(callPhone).then(done, done);
      } else {
        var area = document.createElement("textarea");
        area.value = callPhone;
        document.body.appendChild(area);
        area.select();
        try { document.execCommand("copy"); } catch (err) { /* show number anyway */ }
        area.remove();
        done();
      }
    });
  }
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
  var greetingBubble = null;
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
    syncCallButton();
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
    if (greetingBubble && chatHistory.length === 0) {
      greetingBubble.textContent = d.greeting;
    }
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
        greetingBubble = appendChatMessage("assistant", chatDict().greeting);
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
    greetingBubble = appendChatMessage("assistant", chatDict().greeting);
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
  var YOUTUBE_DEMO_URL = "https://www.youtube.com/watch?v=5NeJiIYLxmI";
  var DEMO_I18N = {
    en: { title: "RoamReady demo video", comingSoon: "Demo video coming soon" },
    vi: { title: "Video demo RoamReady", comingSoon: "Video demo sắp ra mắt" },
    ja: { title: "RoamReadyデモ動画", comingSoon: "デモ動画は近日公開" },
    ko: { title: "RoamReady 데모 영상", comingSoon: "데모 영상 곧 공개" },
    zh: { title: "RoamReady 演示视频", comingSoon: "演示视频即将推出" },
    es: { title: "Video demo de RoamReady", comingSoon: "Video demo próximamente" },
    fr: { title: "Vidéo démo RoamReady", comingSoon: "Vidéo démo bientôt disponible" },
    de: { title: "RoamReady-Demovideo", comingSoon: "Demovideo kommt bald" },
    pt: { title: "Vídeo de demonstração do RoamReady", comingSoon: "Vídeo de demonstração em breve" },
    hi: { title: "RoamReady डेमो वीडियो", comingSoon: "डेमो वीडियो जल्द आ रहा है" }
  };
  function homeLang() {
    var code = String(document.documentElement.lang ||
      window.__roamreadyHomeLang || "en").toLowerCase().split(/[-_]/)[0];
    return DEMO_I18N[code] ? code : "en";
  }
  function isVi() { return homeLang() === "vi"; }
  function demoText() { return DEMO_I18N[homeLang()]; }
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
        note.textContent = demoText().comingSoon;
        note.hidden = false;
      }
      return;
    }
    if (!frame) return;
    var iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
    iframe.title = demoText().title;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
    iframe.allowFullscreen = true;
    frame.innerHTML = "";
    frame.appendChild(iframe);
  }
  if (play) play.addEventListener("click", playDemo);
  if (window.MutationObserver) {
    new MutationObserver(function () {
      var iframe = frame ? frame.querySelector("iframe") : null;
      if (iframe) iframe.title = demoText().title;
      if (note && !note.hidden) note.textContent = demoText().comingSoon;
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }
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
