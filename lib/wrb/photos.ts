/**
 * Cut-out portraits, by FIDE ID: the leading players of the World Rapid and Blitz 2026 and favorites of the elite events.
 *
 * Every image comes from Wikimedia Commons under CC BY or CC BY-SA. Authors and licenses were read from the Commons file
 * pages when each was added. The files in /public are cut-outs of the originals; adaptations of CC BY-SA works are shared under
 * the license of the original. Show a credit for each one on the page: WrbPhotoCredits lists them.
 */
import type { PhotoCredit } from '@/lib/wcc/photos';

const LICENSE = {
  by2: { license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
  by4: { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  bySa2: { license: 'CC BY-SA 2.0 (adaptation shared under CC BY-SA 2.0)', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/' },
  bySa3: { license: 'CC BY-SA 3.0 (adaptation shared under CC BY-SA 3.0)', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/' },
  bySa4: { license: 'CC BY-SA 4.0 (adaptation shared under CC BY-SA 4.0)', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
} as const;

const BOBURSHOKH = { author: 'TheBoburshokh', authorUrl: 'https://commons.wikimedia.org/wiki/User:TheBoburshokh', ...LICENSE.by4 };
const STEFAN = { author: 'Stefan64', authorUrl: 'https://commons.wikimedia.org/wiki/User:Stefan64', ...LICENSE.bySa3 };
const PEETERS = { author: 'Frans Peeters', authorUrl: 'https://www.flickr.com/photos/suspeeters/', ...LICENSE.bySa2 };
const VYSOTSKY = { author: 'Vysotsky', authorUrl: 'https://commons.wikimedia.org/wiki/User:Vysotsky', ...LICENSE.bySa4 };
const ZHAO = { author: 'Yunfan Zhao / lichess.org', authorUrl: 'https://commons.wikimedia.org/wiki/User:Yunfanz', ...LICENSE.bySa4 };

const cutout = (slug: string, file: string, alt: string, source: Pick<PhotoCredit, 'author' | 'authorUrl' | 'license' | 'licenseUrl'>): PhotoCredit => ({
  ...source, alt, src: `/players/wrb/${slug}-cut.webp`, width: 704, height: 948,
  title: file.replace(/\.jpe?g$/, ''), sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`,
  modified: 'Changes: cropped, background removed, converted to black and white, resized',
});

export const WRB_PHOTOS: Record<number, PhotoCredit> = {
  1503014: cutout('carlsen', 'Magnus Carlsen in 2025.jpg', 'Magnus Carlsen at the Rapid & Blitz in Zagreb, 2025', { author: 'Miroslav.vajdic', ...LICENSE.by4 }),
  2093596: cutout('niemann', 'Hans Niemann at the 46th FIDE Chess Olympiad (1).jpg', 'Hans Moke Niemann at the 2026 Chess Olympiad', BOBURSHOKH),
  44507356: cutout('gurel', 'Ediz Gürel at the 46th FIDE Chess Olympiad (cropped v1).jpg', 'Ediz Gurel at the 2026 Chess Olympiad', BOBURSHOKH),
  2047640: cutout('xiong', 'JefferyXiong23.jpg', 'Jeffery Xiong at the board in 2023', STEFAN),
  35009192: cutout('erigaisi', 'Arjun Erigaisi in 2025.jpg', 'Arjun Erigaisi at the board in January 2025', PEETERS),
  25060783: cutout('pranav', 'PranavVenkatesh 2022.jpg', 'Pranav V at the board in 2022', { author: 'Kreymer', ...LICENSE.bySa4 }),
  24133795: cutout('sarana', 'AlexeiSarana24.jpg', 'Alexey Sarana in 2024', STEFAN),
  8603820: cutout('yu', 'Yu Yangyi at the 46th FIDE Chess Olympiad.jpg', 'Yu Yangyi at the 2026 Chess Olympiad', ZHAO),
  8605114: cutout('lei', 'LeiTingjie17.jpg', 'Lei Tingjie at the board in 2017', STEFAN),
  14109336: cutout('lagno', 'Kateryna Lagno in 2019 - 02.jpg', 'Kateryna Lagno at a press conference in 2019', { author: 'Ministry of Sport of the Republic of Tatarstan', authorUrl: 'https://minsport.tatarstan.ru', ...LICENSE.by4 }),
  14114550: cutout('muzychuk', 'MariyaMuzychuk23.jpg', 'Mariya Muzychuk at the board in 2023', STEFAN),
  8614300: cutout('song', 'Song Yuxin at the 46th FIDE Chess Olympiad.jpg', 'Song Yuxin at the 2026 Chess Olympiad', ZHAO),
  497592: cutout('sivanandan', 'Bodhana Sivanandan 2026 Olympiad.jpg', 'Bodhana Sivanandan at the 2026 Chess Olympiad', ZHAO),
  8618020: cutout('lu', 'Lu Miaoyi Tata Steel Challengers 2025.jpg', 'Lu Miaoyi at the Tata Steel Challengers 2025', PEETERS),
  14210363: cutout('omonova', 'Umida Omonova FIDE Women’s World Rapid Championships 2026.jpg', 'Umida Omonova at the Women’s World Rapid Championship 2026', BOBURSHOKH),
  5008123: cutout('koneru', 'Koneru Humpy FIDE Women’s World Rapid Championships 2026.jpg', 'Humpy Koneru at the Women’s World Rapid Championship 2026', BOBURSHOKH),
  5091756: cutout('vaishali', 'Vaishali Rameshbabu FIDE Women’s World Rapid Championships 2026.jpg', 'Vaishali Rameshbabu at the Women’s World Rapid Championship 2026', BOBURSHOKH),
  8603642: cutout('tan', 'TanZhongyi23.jpg', 'Tan Zhongyi at the board in 2023', STEFAN),
  8608059: cutout('zhu', 'Zhu Jiner at the 46th FIDE Chess Olympiad.jpg', 'Zhu Jiner at the 2026 Chess Olympiad', ZHAO),
  5202213: cutout('so', 'Wesley So in 2023.jpg', 'Wesley So at the board in 2023', PEETERS),
  24116068: cutout('giri', 'Anish Giri in 2025.jpg', 'Anish Giri at the board in 2025', PEETERS),
  14204118: cutout('abdusattorov', 'AbduTata2025 (cropped).jpg', 'Nodirbek Abdusattorov at the Tata Steel Masters 2025', PEETERS),
  12940690: cutout('keymer', 'Vincent Keymer in 2025.jpg', 'Vincent Keymer at the board in 2025', PEETERS),
  1039784: cutout('van-foreest', 'Jorden van Foreest in 2024 (cropped).jpg', 'Jorden van Foreest at the board in 2024', PEETERS),
  12521213: cutout('tabatabaei', 'AminTabatabaei23.jpg', 'M. Amin Tabatabaei at the board in 2023', { ...STEFAN, ...LICENSE.bySa4 }),
  12539929: cutout('maghsoodloo', 'ParhamMaghsoodloo23.jpg', 'Parham Maghsoodloo at the board in 2023', STEFAN),
  12923044: cutout('svane', 'FrederikSvane23c.jpg', 'Frederik Svane at the board in 2023', STEFAN),
  13300474: cutout('aronian', 'LevonAronian14a.jpg', 'Levon Aronian at the board in 2014', STEFAN),
  25092340: cutout('nihal', 'NihalSarin23.jpg', 'Nihal Sarin at the board in 2023', STEFAN),
  30953499: cutout('woodward', 'TataSteelChess2026-10 (cropped).jpg', 'Andy Woodward at Tata Steel Chess 2026', VYSOTSKY),
  44599790: cutout('erdogmus', 'TataSteelChess2026-37 (cropped).jpg', 'Yagiz Kaan Erdogmus at the Tata Steel Masters 2026', VYSOTSKY),
  309095: cutout('navara', 'DavidNavara23.jpg', 'David Navara at the board', STEFAN),
  1058401: cutout('roebers', 'Eline Roebers at the Tata Steel Chess Tournament 2024.jpg', 'Eline Roebers at Tata Steel Chess 2024', PEETERS),
  2090732: cutout('yip', 'TataSteelChess2026-21.jpg', 'Carissa Yip at Tata Steel Chess 2026', VYSOTSKY),
  2915138: cutout('salimova', 'Nurgyul Salimova at the Chess Olympiad 2022 in Chennai.jpg', 'Nurgyul Salimova at the 2022 Chess Olympiad', { author: 'Paul Meyer-Dunker', ...LICENSE.bySa4 }),
  4147103: cutout('goryachkina', 'Aleksandra Goryachkina - Tan Zhongyi, Women\'s Candidates Tournament 2024 01 (cropped).jpg', 'Aleksandra Goryachkina at the Women’s Candidates 2024', { author: 'Eldar Azimov', ...LICENSE.bySa4 }),
  4168119: cutout('nepomniachtchi', 'Ian Nepomniachtchi in 2024 (cropped v2).jpg', 'Ian Nepomniachtchi at the board in 2024', PEETERS),
  4264312: cutout('tsolakidou', 'Tsolakidou Stavroula (29199205810) (cropped).jpg', 'Stavroula Tsolakidou at the board', { author: 'Andreas Kontokanis', ...LICENSE.bySa2 }),
  5000017: cutout('anand', 'Viswanathan Anand (2016).jpeg', 'Viswanathan Anand at the board in 2016', { author: 'Wolfgang Jekel', ...LICENSE.by2 }),
  5015197: cutout('harika', 'Harika Dronavalli 2008a.jpg', 'Harika Dronavalli at the board in 2008', { author: 'karpidis', ...LICENSE.by2 }),
  5072786: cutout('aravindh', 'London Chess Classic 2016 Day2-2 (31525646246).jpg', 'Aravindh Chithambaram at the London Chess Classic 2016', { author: 'Wolfgang Jekel', ...LICENSE.by2 }),
  13413937: cutout('suleymanli', 'Aydin Suleymanli 2023.jpg', 'Aydin Suleymanli at the board in 2023', { author: 'Vladimir Barskij', ...LICENSE.bySa3 }),
  20000197: cutout('oro', 'FaustinoOroTata2025 (cropped).jpg', 'Faustino Oro at Tata Steel Chess 2025', PEETERS),
  24126055: cutout('dubov', 'DaniilDubov19a.jpg', 'Daniil Dubov at the board', { ...STEFAN, ...LICENSE.bySa4 }),
  25073230: cutout('rakshitta', 'Rakshitta.jpg', 'Rakshitta Ravi at the board', { author: 'Amathayop', ...LICENSE.bySa4 }),
};
