// Server-owned fixed messages. No user text, links, identifiers or attachments.
export const LOBBY_PHRASES = [
  {id:'hello',text:'Hello everyone!',bn:'সবাইকে স্বাগতম!'},
  {id:'nice',text:'Nice to be here.',bn:'এখানে এসে ভালো লাগছে।'},
  {id:'music',text:'Music is a great topic.',bn:'গান নিয়ে কথা বলতে ভালো লাগে।'},
  {id:'sports',text:'I enjoy sports.',bn:'খেলাধুলা আমার ভালো লাগে।'},
  {id:'books',text:'I enjoy books and stories.',bn:'বই ও গল্প আমার ভালো লাগে।'},
  {id:'learning',text:'Learning new things is fun.',bn:'নতুন কিছু শিখতে ভালো লাগে।'},
  {id:'nature',text:'Nature is beautiful.',bn:'প্রকৃতি সুন্দর।'},
  {id:'agree',text:'I agree!',bn:'আমি একমত!'},
  {id:'interesting',text:'That is interesting.',bn:'বিষয়টি মজার।'},
  {id:'thanks',text:'Thank you, everyone.',bn:'সবাইকে ধন্যবাদ।'},
  {id:'respect',text:'Let’s keep the conversation respectful.',bn:'সবাই সম্মানের সঙ্গে কথা বলি।'},
  {id:'goodbye',text:'Have a lovely day!',bn:'সবার দিনটি সুন্দর হোক!'},
] as const;
export type LobbyPhraseId=(typeof LOBBY_PHRASES)[number]['id'];
export type LobbyMessage={id:string;phraseId:LobbyPhraseId;mine:boolean};
export type LobbySnapshot={messages:LobbyMessage[]};
