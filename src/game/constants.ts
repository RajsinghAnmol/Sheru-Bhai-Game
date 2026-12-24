export const TILE = 4.5;
export const GRID_W = 25;
export const GRID_H = 25;
export const SUB = 3;
export const NAV_W = GRID_W * SUB;
export const NAV_H = GRID_H * SUB;

export const SHERU_IDLE_IMG = '/src/assets/images/sheru_boss_cutout_1798093780060.jpg';
export const SHERU_WALK_IMG = '/src/assets/images/sheru_walk_left_1798094852869.jpg';
export const SHERU_SIDE_IMG = '/src/assets/images/sheru_side_walk_1798094881658.jpg';
export const SHERU_BACK_IMG = '/src/assets/images/sheru_back_view_1798094855890.jpg';
export const SHERU_CHASE_IMG = '/src/assets/images/sheru_chase_lunge_1798094858885.jpg';
export const SHERU_SCARE_IMG = '/src/assets/images/sheru_horror_scare_1798093780855.jpg';

// 25x25 12-Wing Sheru Mahal Estate: Corridors at r6, r12, r18 and c6, c18
export const MAP: number[][] = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], // 0
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 1 Vault | Banquet | Suite
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 2
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 3
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 4
  [1,1,1,0,1,1,0,1,1,1,1,1,0,1,1,1,1,1,0,1,1,0,1,1,1], // 5
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 6 North Loop
  [1,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,1], // 7 Showroom | Atrium | Office
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 8
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 9
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 10
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 11
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 12 Central Cross Corridor
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 13 Armory | Atrium | Kitchen
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 14
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 15
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 16
  [1,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,1], // 17
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 18 South Loop
  [1,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,0,1,1,1], // 19 Wine Cellar | Foyer | Pool
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 20
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1], // 21
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 22
  [1,0,0,0,0,1,0,1,0,0,0,0,0,0,0,0,0,1,0,1,0,0,0,0,1], // 23
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1], // 24
];

export interface WardrobeDef {
  tx: number;
  tz: number;
  rot: number;
  label: string;
}

export const WARDROBES: WardrobeDef[] = [
  { tx: 1, tz: 1, rot: 0, label: 'Vault Wardrobe' },
  { tx: 23, tz: 1, rot: 0, label: 'Master Suite Wardrobe' },
  { tx: 1, tz: 11, rot: Math.PI, label: 'Showroom Closet' },
  { tx: 23, tz: 11, rot: Math.PI, label: 'Office Safe Closet' },
  { tx: 1, tz: 16, rot: Math.PI, label: 'Armory Locker' },
  { tx: 23, tz: 16, rot: Math.PI, label: 'Kitchen Pantry' },
  { tx: 1, tz: 23, rot: Math.PI, label: 'Cellar Cabinet' },
  { tx: 23, tz: 23, rot: Math.PI, label: 'Pool Cabana' },
];

export interface MissionMeta {
  id: number;
  title: string;
  desc: string;
}

export const MISSIONS: MissionMeta[] = [
  {
    id: 0,
    title: '1. Black Money Audit',
    desc: 'Collect 3 Gold Ledgers, drink Gold Chai, stamp ₹500 Cr receipt & escape.',
  },
  {
    id: 1,
    title: '2. Viral Reels Shoot',
    desc: 'Find Diamond Lens, snap 3 evidence photos, upload at Office Wi-Fi & escape.',
  },
  {
    id: 2,
    title: '3. VIP Auction Heist',
    desc: 'Gather Crown, Shades & Car Key, place on Podium, hit Gate Switch & escape.',
  },
];

export interface CutsceneLine {
  speaker: string;
  line: string;
  spoken: string;
  style?: string;
  isSheru?: boolean;
}

export const CUTSCENE: CutsceneLine[] = [
  {
    speaker: 'Chintu Reporter (Live Cam)',
    line: '"Namaste viewers! Aaj hum Sheru Mahal ke andhere palace mein aaye hain—Sheru Bhai ke exclusive interview ke liye!"',
    spoken: 'नमस्ते व्यूअर्स! <breath> आज हम शेरू महल के इस डरावने अंधेरे पैलेस में आए हैं... शेरू भाई के एक्सक्लूसिव इंटरव्यू के लिए!',
    style: 'Nervous yet excited young Indian news reporter whispering urgently in Hindi with a natural Mumbai-Delhi accent',
    isSheru: false,
  },
  {
    speaker: 'Sheru Bhai (Alpha Boss)',
    line: '"Arban tarban, arban kharban... million, grazillion, trillion dollar! Dekh rahe ho yeh white suit aur gold chain?"',
    spoken: 'अरबन तरबन... अरबन खरबन! मिलियन, ग्रेज़िलियन, ट्रिलियन डॉलर! <laugh> देख रहे हो यह व्हाइट सूट और असली सोने की चेन?',
    style: 'Deep, booming, arrogant North Indian underworld lion boss speaking Hindi with heavy bass swagger, dramatic pauses, and menacing chuckle',
    isSheru: true,
  },
  {
    speaker: 'Chintu Reporter',
    line: '"Sir bas ek chhota sa sawal—Income Tax wale pooch rahe the, aapke Gold Vault aur Hypercar ka GST bill kahan hai?"',
    spoken: 'सर, बस एक छोटा सा सवाल! <breath> इनकम टैक्स वाले पूछ रहे थे, आपके गोल्ड वॉल्ट और हाइपरकार का जीएसटी बिल कहाँ है?',
    style: 'Trembling, fast-talking young Indian journalist nervously asking a dangerous question in Hindi',
    isSheru: false,
  },
  {
    speaker: 'Sheru Bhai (Bares Fangs)',
    line: '"Tadban tadban... tadap tadap ke maara! Gate lock karo!! Aaj tum aur tumhara camera—dono yahin dafan honge!"',
    spoken: 'तड़बन तड़बन! तड़प तड़प के मारा! <breath> गेट लॉक करो!! आज तुम और तुम्हारा कैमरा... दोनों यहीं दफ़न होंगे!',
    style: 'Terrifying furious deep-voiced Hindi horror villain roaring with cold deadly rage and echoing dramatic intensity',
    isSheru: true,
  },
];

export interface DialogueEntry {
  subtitle: string;
  spoken: string;
  style?: string;
}

export const SHERU_DIALOGUES: {
  spotted: DialogueEntry[];
  stalking: DialogueEntry[];
  stunned: DialogueEntry;
  caught: DialogueEntry;
} = {
  spotted: [
    {
      subtitle: 'Sheru Bhai: "Arban tarban! Arban kharban! Aaj tujhe Sheru kha jayega!"',
      spoken: 'अरबन तरबन! अरबन खरबन! <breath> आज तुझे शेरू खा जाएगा, चिंटू!',
      style: 'Booming enraged North Indian horror boss roaring in Hindi with menacing thrill',
    },
    {
      subtitle: 'Sheru Bhai: "Tadban tadban... tadap tadap ke maara! Bhaag Chintu!"',
      spoken: 'तड़बन तड़बन! तड़प तड़प के मारा! <laugh> भाग चिंटू, जितना भाग सकता है!',
      style: 'Sinister, mocking, deep gravelly Hindi villain voice chasing prey',
    },
    {
      subtitle: 'Sheru Bhai: "Meri boli... ek arab! Gate band hai, kahan bhagega?"',
      spoken: 'मेरी बोली... एक अरब! <breath> गेट बंद है! अब कहाँ भागेगा तू?',
      style: 'Heavy, cold, booming North Indian don speaking menacingly in Hindi',
    },
    {
      subtitle: 'Sheru Bhai: "Million, grazillion, trillion dollar... aur teri aakhiri raat!"',
      spoken: 'मिलियन, ग्रेज़िलियन, ट्रिलियन डॉलर... और तेरी आख़िरी रात!',
      style: 'Dark theatrical Hindi villain flexing power with terrifying bass delivery',
    },
  ],
  stalking: [
    {
      subtitle: 'Sheru Bhai: "Let ke maara... baith ke maara... khade hoke maara..."',
      spoken: 'लेट के मारा... बैठ के मारा... खड़े होके मारा... <breath> बाहर निकल!',
      style: 'Low, creepy, whispering-then-rumbling Hindi predator prowling in the dark',
    },
    {
      subtitle: 'Sheru Bhai: "Bahar aa ja Chintu... Sheru ki naak bahut tez hai..."',
      spoken: 'बाहर आ जा चिंटू... <breath> शेरू की नाक बहुत तेज़ है!',
      style: 'Eerie, slow, deep raspy Hindi villain taunting someone hiding in a dark closet',
    },
    {
      subtitle: 'Sheru Bhai: "Arban tarban... kharban... teri saansein sun raha hoon!"',
      spoken: 'अरबन तरबन... खरबन... तेरी साँसें सुन रहा हूँ मैं!',
      style: 'Chilling, gravelly, close-up Hindi horror whisper with deep chest resonance',
    },
    {
      subtitle: 'Sheru Bhai: "Camera aur mic dono yahin chhod de..."',
      spoken: 'कैमरा और माइक... दोनों यहीं छोड़ दे... <laugh>',
      style: 'Cold menacing North Indian gang boss speaking slowly in Hindi with dark smirk',
    },
  ],
  stunned: {
    subtitle: 'Sheru Bhai: "GRRAAAH!! Meri aankhein!! Ruk ja Chintu!"',
    spoken: 'आर्ग्गह!! मेरी आँखें! <gasp> रुक जा चिंटू, तुझे छोडूंगा नहीं!',
    style: 'Deep furious lion boss shouting in sudden shock and angry pain in Hindi',
  },
  caught: {
    subtitle: 'Sheru Bhai: "Tadban tadban! Khel khatam, Chintu!"',
    spoken: 'तड़बन तड़बन! <laugh> खेल ख़तम, चिंटू!',
    style: 'Loud terrifying triumphant Bollywood horror villain roaring in Hindi',
  },
};

export function gridToWorld(tx: number, tz: number): { x: number; z: number } {
  return {
    x: (tx - GRID_W / 2 + 0.5) * TILE,
    z: (tz - GRID_H / 2 + 0.5) * TILE,
  };
}

export function worldToGrid(wx: number, wz: number): { tx: number; tz: number } {
  return {
    tx: Math.floor(wx / TILE + GRID_W / 2),
    tz: Math.floor(wz / TILE + GRID_H / 2),
  };
}

export function worldToNav(wx: number, wz: number): { nx: number; nz: number } {
  const cell = TILE / SUB;
  return {
    nx: Math.max(0, Math.min(NAV_W - 1, Math.floor((wx + (GRID_W * TILE) / 2) / cell))),
    nz: Math.max(0, Math.min(NAV_H - 1, Math.floor((wz + (GRID_H * TILE) / 2) / cell))),
  };
}

export function navToWorld(nx: number, nz: number): { x: number; z: number } {
  const cell = TILE / SUB;
  return {
    x: (nx + 0.5) * cell - (GRID_W * TILE) / 2,
    z: (nz + 0.5) * cell - (GRID_H * TILE) / 2,
  };
}

export function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(cs).padStart(2, '0')}`;
}
