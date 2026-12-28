import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
export type Language='en'|'bn';
export type Theme='dark'|'light';
type Prefs={language:Language;theme:Theme;sound:boolean};
const defaultPrefs:Prefs={language:'en',theme:'dark',sound:false};
const key='vibematch.preferences.v1';
function read():Prefs{
 try{const raw=JSON.parse(localStorage.getItem(key)||'{}');return {language:raw.language==='bn'?'bn':'en',theme:raw.theme==='light'?'light':'dark',sound:raw.sound===true};}catch{return defaultPrefs;}
}
type Sound='match'|'message'|'game'|'reward';
let context:AudioContext|null=null;
let soundEnabled=false;
let lastSound=0;
export function unlockSound(){
 if(!soundEnabled||typeof window==='undefined')return;
 try{context ||= new AudioContext();if(context.state==='suspended')void context.resume().catch(()=>{});}catch{}
}
export function playVibeSound(kind:Sound){
 if(!soundEnabled||!context||context.state!=='running'||Date.now()-lastSound<180)return;
 lastSound=Date.now();
 const tones:Record<Sound,number[]>={match:[523,784],message:[659],game:[440,660],reward:[523,659,784]};
 try{tones[kind].forEach((frequency,i)=>{
  const osc=context!.createOscillator(),gain=context!.createGain(),start=context!.currentTime+i*.105;
  osc.type='sine';osc.frequency.value=frequency;gain.gain.setValueAtTime(0.0001,start);gain.gain.exponentialRampToValueAtTime(.065,start+.014);gain.gain.exponentialRampToValueAtTime(.0001,start+.14);
  osc.connect(gain);gain.connect(context!.destination);osc.start(start);osc.stop(start+.15);
 });}catch{}
}
const translations:Record<string,string>={
"Reconnecting. Your draft will be kept.":"পুনরায় সংযোগ হচ্ছে। আপনার খসড়া রাখা হবে।",
"Chat is currently unavailable for your account.":"আপনার অ্যাকাউন্টে এখন চ্যাট করা যাচ্ছে না।",
"Mutual friendships are saved securely to your visitor identity without registration. All messages follow the same text safety rules.":"পারস্পরিক বন্ধুত্ব আপনার ভিজিটর পরিচয়ের সঙ্গে নিরাপদে সংরক্ষিত থাকে। সব মেসেজে একই নিরাপত্তা নিয়ম প্রযোজ্য।",
"During any stranger conversation, both people can choose Add Friend. Once mutually accepted, they appear here forever — no phone numbers or social links required.":"অপরিচিত কারও সঙ্গে কথা বলার সময় দুজনই বন্ধু যোগ করতে পারবেন। দুজন গ্রহণ করলে এখানে দেখা যাবে; ফোন নম্বর বা সামাজিক লিংকের প্রয়োজন নেই।",
"Same safety policy applies to friends: personal contact info, links, and abusive language remain strictly blocked.":"বন্ধুদের ক্ষেত্রেও একই নিরাপত্তা নীতি প্রযোজ্য: ব্যক্তিগত যোগাযোগের তথ্য, লিংক ও আপত্তিকর ভাষা ব্লক করা হয়।",
"Audio Call":"অডিও কল",
"Friend Request Sent":"বন্ধুত্বের অনুরোধ পাঠানো হয়েছে",
"Accept Mutual Friend":"বন্ধুত্ব গ্রহণ করুন",
"Pending review":"পর্যালোচনা চলছে",
"Play Together":"একসঙ্গে খেলুন",
"New invitation":"নতুন আমন্ত্রণ",
"Watching together":"একসঙ্গে দেখছেন",
"YouTube video link":"YouTube ভিডিও লিংক",
"Invite partner":"সঙ্গীকে আমন্ত্রণ",
"Partner is offline.":"সঙ্গী অফলাইনে।",
"Cancel invite":"আমন্ত্রণ বাতিল",
"Shared video":"শেয়ার করা ভিডিও",
"End watch":"দেখা শেষ করুন",
"Accept & load video":"গ্রহণ ও ভিডিও চালু করুন",
"Checking verification status":"যাচাইয়ের অবস্থা দেখা হচ্ছে",
"Verification approved":"যাচাই অনুমোদিত",
"Verification in progress":"যাচাই চলছে",
"Please wait. We are checking your account.":"অপেক্ষা করুন। আপনার অ্যাকাউন্ট যাচাই করা হচ্ছে।",
"Your selfie has been submitted privately. Your request is under review. You can return later in this browser. Private matching and other verified features remain locked until approval. Pending requests expire after seven days.":"আপনার সেলফি ব্যক্তিগতভাবে জমা হয়েছে। অনুরোধ পর্যালোচনায় আছে। পরে একই ব্রাউজারে ফিরতে পারবেন। অনুমোদন না হওয়া পর্যন্ত ব্যক্তিগত ম্যাচিং এবং অন্য যাচাইকৃত সুবিধা বন্ধ থাকবে। অপেক্ষমাণ অনুরোধ সাত দিন পর মেয়াদোত্তীর্ণ হবে।",
"Verify your eligibility before joining":"যোগ দেওয়ার আগে যোগ্যতা যাচাই করুন",
"Submit a selfie and confirm adult eligibility. Automatic screening or an administrator will review your request before chat access.":"একটি সেলফি জমা দিন এবং প্রাপ্তবয়স্ক হওয়ার যোগ্যতা নিশ্চিত করুন। চ্যাটের আগে স্বয়ংক্রিয় স্ক্রিনিং অথবা অ্যাডমিন অনুরোধ পর্যালোচনা করবেন।",
"Face the camera in clear lighting. Your camera opens only with your permission and stops after capture. No screen photos, masks, avatars, or uploaded files.":"পর্যাপ্ত আলোতে ক্যামেরার দিকে তাকান। আপনার অনুমতি পেলেই ক্যামেরা চালু হবে এবং ছবি তোলার পর বন্ধ হবে। স্ক্রিনের ছবি, মাস্ক, অ্যাভাটার বা আপলোড করা ফাইল গ্রহণযোগ্য নয়।",
"Submit selfie for verification":"যাচাইয়ের জন্য সেলফি জমা দিন",
"Submitting for review…":"পর্যালোচনার জন্য জমা হচ্ছে…",
"Terms & Policy":"শর্ত ও নীতিমালা",
"Community policy update:":"কমিউনিটি নীতিমালা আপডেট:",
"Allow optional local AI quality screening of my selfie. This does not confirm age or identity.":"সেলফির মান যাচাই করতে ঐচ্ছিক স্থানীয় AI স্ক্রিনিংয়ের অনুমতি দিন। এটি বয়স বা পরিচয় নিশ্চিত করে না।",
"I confirm I am aged 18 or older and identify with the global Bangladeshi community. Do not share contact information, passwords, personal or financial details, external links, abusive content or arrange in-person meetings. Report or block suspicious behavior. The Limited Access lobby only allows prepared public messages; no direct messaging, custom text, photos or links. Messages are visible to the lobby and authorized administrators. The platform cannot guarantee anyone's identity or safety.":"আমি নিশ্চিত করছি আমার বয়স ১৮ বছর বা বেশি এবং আমি বিশ্বব্যাপী বাংলাদেশি কমিউনিটির সঙ্গে সম্পৃক্ত। যোগাযোগের তথ্য, পাসওয়ার্ড, ব্যক্তিগত বা আর্থিক তথ্য, বাইরের লিংক বা আপত্তিকর কনটেন্ট শেয়ার করবেন না এবং সরাসরি দেখা করার আয়োজন করবেন না। সন্দেহজনক আচরণ রিপোর্ট বা ব্লক করুন। সীমিত লবি শুধু পূর্বনির্ধারিত পাবলিক মেসেজ অনুমোদন করে; সরাসরি চ্যাট, নিজস্ব লেখা, ছবি বা লিংক নয়। লবি ও অনুমোদিত অ্যাডমিন মেসেজ দেখতে পারেন। কারও পরিচয় বা নিরাপত্তার নিশ্চয়তা প্ল্যাটফর্ম দিতে পারে না।",
"I agree that authorized administrators may review my verification selfie and, if approved, retain it privately until my account is deleted.":"আমি সম্মত যে অনুমোদিত অ্যাডমিন আমার যাচাইয়ের সেলফি পর্যালোচনা করতে পারবেন এবং অনুমোদিত হলে অ্যাকাউন্ট ডিলিট হওয়া পর্যন্ত ব্যক্তিগতভাবে সংরক্ষণ করতে পারবেন।",
"Pending requests expire after seven days. My default public name is VibeMate, which an administrator may change.":"অপেক্ষমাণ অনুরোধ সাত দিন পর মেয়াদোত্তীর্ণ হবে। আমার ডিফল্ট পাবলিক নাম VibeMate, যা অ্যাডমিন পরিবর্তন করতে পারেন।",
"Authorized administrators may review new stranger text messages when a safety review is required. A visible notice appears during review, which lasts up to 10 minutes and can be stopped at any time. Review reasons and audits are recorded; earlier messages are not included. Call audio/video is not monitored or recorded. To check notification delivery, the app reports IDs and timestamps when its own alerts, announcements or ads are received and visible; this does not capture your screen or device content. Recent delivery receipts expire after 24 hours of inactivity. Camera permission is required for a new selfie. I can withdraw audit consent, which pauses stranger matching.":"নিরাপত্তা পর্যালোচনার প্রয়োজন হলে অনুমোদিত অ্যাডমিন নতুন অপরিচিত টেক্সট মেসেজ পর্যালোচনা করতে পারেন। পর্যালোচনার সময় দৃশ্যমান নোটিশ থাকবে; এটি সর্বোচ্চ ১০ মিনিট চলবে এবং যেকোনো সময় বন্ধ করা যায়। পর্যালোচনার কারণ ও অডিট রেকর্ড থাকে; আগের মেসেজ অন্তর্ভুক্ত নয়। কলের অডিও/ভিডিও পর্যবেক্ষণ বা রেকর্ড করা হয় না। নোটিফিকেশন পৌঁছানো যাচাইয়ে অ্যাপ নিজের অ্যালার্ট, ঘোষণা বা বিজ্ঞাপন পাওয়া ও দৃশ্যমান হওয়ার আইডি ও সময় পাঠায়; এতে স্ক্রিন বা ডিভাইসের কনটেন্ট ক্যাপচার করা হয় না। ২৪ ঘণ্টা নিষ্ক্রিয় থাকলে সাম্প্রতিক ডেলিভারি রিসিপ্ট মেয়াদোত্তীর্ণ হয়। নতুন সেলফির জন্য ক্যামেরার অনুমতি প্রয়োজন। আমি অডিট সম্মতি প্রত্যাহার করতে পারি, এতে অপরিচিত ম্যাচিং থামবে।",
"Your selfie is stored encrypted and processed locally by an automated face/quality detector and accessible only to authorized administrators. Approved selfies are kept while your visitor account exists. Rejected or expired submissions are deleted. To request deletion of your visitor account and selfie, contact the platform administrator. Limited backup copies may expire later. No automated identity matching or gender estimation is used. Local face detection checks whether a clear face is visible. A selfie alone cannot establish age, liveness or gender. Your gender is self-declared. You may choose Prefer not to say; administrators can correct or hide your public gender after clarification.":"আপনার সেলফি এনক্রিপ্টেড অবস্থায় সংরক্ষণ এবং স্থানীয় স্বয়ংক্রিয় মুখ/মান শনাক্তকারী দিয়ে প্রক্রিয়া করা হয়; শুধু অনুমোদিত অ্যাডমিন দেখতে পারেন। অনুমোদিত সেলফি ভিজিটর অ্যাকাউন্ট থাকা পর্যন্ত রাখা হয়। প্রত্যাখ্যাত বা মেয়াদোত্তীর্ণ জমা মুছে ফেলা হয়। অ্যাকাউন্ট ও সেলফি মুছতে প্ল্যাটফর্মের অ্যাডমিনের সঙ্গে যোগাযোগ করুন। সীমিত ব্যাকআপ কপি পরে মেয়াদোত্তীর্ণ হতে পারে। স্বয়ংক্রিয় পরিচয় মিলানো বা লিঙ্গ অনুমান করা হয় না। স্থানীয় মুখ শনাক্তকরণ শুধু স্পষ্ট মুখ দেখা যাচ্ছে কি না দেখে। একটি সেলফি দিয়ে বয়স, জীবিত উপস্থিতি বা লিঙ্গ নিশ্চিত করা যায় না। লিঙ্গ আপনি নিজে ঘোষণা করেন। বলতে চাই না বেছে নিতে পারেন; ব্যাখ্যা পাওয়ার পর অ্যাডমিন প্রকাশ্য লিঙ্গ সংশোধন বা লুকাতে পারেন।",
"Start a text match. Complete 40 two-way text exchanges before applying for admin-approved calls.":"টেক্সট ম্যাচ শুরু করুন। অ্যাডমিন অনুমোদিত কলের আবেদন করার আগে ৪০টি দ্বিমুখী টেক্সট আদানপ্রদান সম্পন্ন করুন।",
"Wait for admin approval before entering a text match.":"টেক্সট ম্যাচে ঢোকার আগে অ্যাডমিন অনুমোদনের জন্য অপেক্ষা করুন।",
"Admin approved":"অ্যাডমিন অনুমোদিত",
"Welcome,":"স্বাগতম,",
"Your review is complete. You can now start chatting with other approved members.":"আপনার পর্যালোচনা সম্পন্ন। এখন অন্য অনুমোদিত সদস্যের সঙ্গে চ্যাট করতে পারবেন।",
"Enter VibeMatch BD":"VibeMatch BD-তে প্রবেশ করুন",
"Public avatar and interests are visible to matched partners and friends.":"আপনার অ্যাভাটার ও আগ্রহ ম্যাচ হওয়া সঙ্গী এবং বন্ধুদের কাছে দৃশ্যমান।",

 'Home':'হোম','Live Chat':'লাইভ চ্যাট','Friends':'বন্ধুরা','Start Chatting':'চ্যাট শুরু করুন','Settings':'সেটিংস','Language':'ভাষা','Appearance':'থিম','Dark':'ডার্ক','Light':'লাইট','Sound effects':'সাউন্ড ইফেক্ট','On':'চালু','Off':'বন্ধ','Vibe Profile':'ভাইব প্রোফাইল','Close':'বন্ধ করুন','Save profile':'প্রোফাইল সেভ করুন','Nickname':'ডাকনাম','Avatar':'অ্যাভাটার','Interests':'আগ্রহ','Trust score':'ট্রাস্ট স্কোর','Choose up to 5 interests':'সর্বোচ্চ ৫টি আগ্রহ বেছে নিন','Your nickname is managed by the admin.':'আপনার ডাকনাম অ্যাডমিন নিয়ন্ত্রণ করেন।','Profile saved.':'প্রোফাইল সেভ হয়েছে।','Saving…':'সেভ হচ্ছে…','Music':'সংগীত','Movies':'সিনেমা','Gaming':'গেমস','Technology':'প্রযুক্তি','Sports':'খেলাধুলা','Travel':'ভ্রমণ','Books':'বই','Food':'খাবার','Study':'পড়াশোনা','Art':'শিল্প',
 'Meet as strangers.':'অপরিচিত হিসেবে পরিচয়।','Stay as friends.':'বন্ধু হয়ে থাকুন।','Connect with Bangladeshis worldwide through text, voice and video.':'বিশ্বজুড়ে বাংলাদেশিদের সঙ্গে টেক্সট, ভয়েস ও ভিডিওতে যুক্ত হোন।','Get Started':'শুরু করুন','Enter Chat':'চ্যাটে প্রবেশ করুন','Checking access…':'প্রবেশ যাচাই হচ্ছে…','Reconnecting…':'পুনরায় সংযোগ হচ্ছে…','18+ only':'শুধু ১৮+','Verified access':'যাচাইকৃত প্রবেশ','Verification required':'যাচাই প্রয়োজন','No account registration':'অ্যাকাউন্ট রেজিস্ট্রেশন নেই','Text chat':'টেক্সট চ্যাট','Voice calls':'ভয়েস কল','Video calls':'ভিডিও কল','For any enquiries, contact:':'যেকোনো প্রয়োজনে যোগাযোগ:','Powered by':'পরিচালনায়',
 'Friends Dashboard':'বন্ধুদের ড্যাশবোর্ড','Your friends':'আপনার বন্ধুরা','Online':'অনলাইন','Online now':'এখন অনলাইন','Offline':'অফলাইন','Unknown':'অজানা','Chat':'চ্যাট','History':'ইতিহাস','New message':'নতুন মেসেজ','Match New Stranger':'নতুন অপরিচিত খুঁজুন','No mutual friends yet':'এখনো কোনো পারস্পরিক বন্ধু নেই','Start Matching':'ম্যাচিং শুরু করুন','Find Next Stranger':'পরবর্তী অপরিচিত খুঁজুন','Start Text Match':'টেক্সট ম্যাচ শুরু করুন','Ready to match':'ম্যাচের জন্য প্রস্তুত','Conversation ended':'কথোপকথন শেষ','Finding a verified stranger…':'যাচাইকৃত অপরিচিত খোঁজা হচ্ছে…','Waiting for admin approval…':'অ্যাডমিনের অনুমোদনের অপেক্ষায়…','Waiting for admin approval':'অ্যাডমিনের অনুমোদনের অপেক্ষায়','Cancel':'বাতিল','Cancel Search':'খোঁজা বাতিল','Next':'পরবর্তী','Disconnect':'সংযোগ বিচ্ছিন্ন করুন','Add Friend':'বন্ধু যোগ করুন','Request sent':'অনুরোধ পাঠানো হয়েছে','Chat with friend':'বন্ধুর সঙ্গে চ্যাট','Voice':'ভয়েস','Video':'ভিডিও','Voice Call':'ভয়েস কল','Video Call':'ভিডিও কল','Accept':'গ্রহণ করুন','Decline':'প্রত্যাখ্যান করুন','End Call':'কল শেষ করুন','Text':'টেক্সট','Male':'পুরুষ','Female':'নারী','Prefer not to say':'বলতে চাই না','Sent':'পাঠানো হয়েছে','Delivered':'পৌঁছেছে','Seen':'দেখেছে','Last seen':'সর্বশেষ অনলাইন','is typing…':'টাইপ করছেন…','Live private chat':'লাইভ ব্যক্তিগত চ্যাট','Chat unavailable':'চ্যাট অনুপলব্ধ','Your friend is offline. You can read your chat history and send a new message when they return.':'বন্ধু এখন অফলাইনে। আগের চ্যাট পড়তে পারবেন, আবার অনলাইনে এলে মেসেজ পাঠাতে পারবেন।','Write a respectful message…':'সম্মানজনক মেসেজ লিখুন…','Send message':'মেসেজ পাঠান','Send friend message':'বন্ধুকে মেসেজ পাঠান','Message':'মেসেজ','Smart matching':'স্মার্ট ম্যাচিং','Shared interests':'মিল থাকা আগ্রহ','Interest matching includes random fallback.':'মিলে যাওয়া আগ্রহকে অগ্রাধিকার দেওয়া হয়; না মিললে সাধারণ ম্যাচ হবে।','Edit profile':'প্রোফাইল সম্পাদনা','Open chat':'চ্যাট খুলুন','Verified':'যাচাইকৃত',
 'Your location':'আপনার এলাকা','Country':'দেশ','Select country':'দেশ নির্বাচন করুন','City / District':'শহর / জেলা','Area / Neighbourhood':'এলাকা / মহল্লা',
 'Enter your country, city or district, and neighbourhood. Only authorized administrators can see this information. Do not enter your street or home address.':'দেশ, শহর বা জেলা এবং এলাকার নাম লিখুন। শুধু অনুমোদিত অ্যাডমিনরা এই তথ্য দেখতে পারবেন। রাস্তা বা বাসার ঠিকানা লিখবেন না।',
 'By accepting, I agree to submit my self-reported country, city/district and neighbourhood to authorized administrators. This is not GPS or verified location. It is stored privately until updated, consent is withdrawn, or my account is deleted. I can update it in Privacy Settings.':'গ্রহণ করার মাধ্যমে আমি আমার দেওয়া দেশ, শহর/জেলা ও এলাকার তথ্য অনুমোদিত অ্যাডমিনদের কাছে জমা দিতে সম্মত হচ্ছি। এটি GPS বা যাচাইকৃত অবস্থান নয়। তথ্য পরিবর্তন, সম্মতি প্রত্যাহার বা অ্যাকাউন্ট মুছে ফেলার আগ পর্যন্ত গোপনে সংরক্ষিত থাকবে। Privacy Settings থেকে তথ্য পরিবর্তন করতে পারব।',
 'Welcome to VibeMatch BD':'VibeMatch BD-তে স্বাগতম','I am 18+ and I confirm my eligibility to enter VibeMatch BD.':'আমি ১৮ বছরের বেশি বয়সী এবং VibeMatch BD-তে প্রবেশের যোগ্যতা নিশ্চিত করছি।','Declare your gender (self-reported)':'নিজের লিঙ্গ ঘোষণা করুন','I Accept & Continue':'গ্রহণ করছি ও এগিয়ে যাচ্ছি','Back to home':'হোমে ফিরে যান','Pre-entry verification':'প্রবেশের আগে যাচাই','Terms & Policy accepted':'শর্ত ও নীতিমালা গৃহীত','Change declaration / consent':'ঘোষণা / সম্মতি পরিবর্তন','Live camera selfie required':'লাইভ ক্যামেরা সেলফি প্রয়োজন','Enable Camera':'ক্যামেরা চালু করুন','Open Camera to Verify':'যাচাই করতে ক্যামেরা খুলুন','Capture Selfie':'সেলফি তুলুন','Retake':'আবার তুলুন','Submit for Verification':'যাচাইয়ের জন্য জমা দিন','New selfie required':'নতুন সেলফি প্রয়োজন','Check status':'স্ট্যাটাস দেখুন','Chat while you wait':'অপেক্ষা করার সময় চ্যাট করুন','Join Limited Access':'সীমিত প্রবেশে যোগ দিন','Verification pending':'যাচাই অপেক্ষমাণ','Pause':'বিরতি','Resume':'চালু করুন',
 'VibePlay':'VibePlay','Watch Together':'একসঙ্গে দেখুন','Play':'খেলুন','Invite':'আমন্ত্রণ','Roll dice':'ডাইস ঘোরান','Your turn':'আপনার পালা','Partner’s turn':'সঙ্গীর পালা','You won!':'আপনি জিতেছেন!','Partner won!':'সঙ্গী জিতেছেন!','Draw':'ড্র','Dismiss':'বন্ধ করুন','Report':'রিপোর্ট','Block':'ব্লক','Remove friend':'বন্ধু সরান'
};
const translate=(language:Language,value:string)=>language==='bn'?(translations[value]||value):value;
type Experience=Prefs&{setLanguage:(v:Language)=>void;setTheme:(v:Theme)=>void;setSound:(v:boolean)=>void;t:(v:string)=>string};
const fallback:Experience={...defaultPrefs,setLanguage:()=>{},setTheme:()=>{},setSound:()=>{},t:v=>v};
const ExperienceContext=createContext<Experience>(fallback);
export function ExperienceProvider({children}:{children:ReactNode}){
 const [prefs,setPrefs]=useState(read);
 useEffect(()=>{
  try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}
  document.documentElement.dataset.vibeTheme=prefs.theme;
  document.documentElement.lang=prefs.language;
  soundEnabled=prefs.sound;
 },[prefs]);
 useEffect(()=>{const start=()=>unlockSound();window.addEventListener('pointerdown',start);window.addEventListener('keydown',start);return()=>{window.removeEventListener('pointerdown',start);window.removeEventListener('keydown',start);};},[]);
 return <ExperienceContext.Provider value={{...prefs,t:v=>translate(prefs.language,v),setLanguage:v=>setPrefs(p=>({...p,language:v})),setTheme:v=>setPrefs(p=>({...p,theme:v})),setSound:v=>{soundEnabled=v;if(v)unlockSound();setPrefs(p=>({...p,sound:v}));}}}>{children}</ExperienceContext.Provider>;
}
export const useExperience=()=>useContext(ExperienceContext);
