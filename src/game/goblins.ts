import { attack, splashRings, tower } from './tower-data';
import type { HumanTowerId, TowerDefinition } from './towers';

/** Goblin Airship (e005), ordered by command-card position. */
export const GOBLIN_CARD = ['goblin-factory','goblin-sappers','goblin-minelayer','goblin-shredder',
  'goblin-alchemist','goblin-blademaster','goblin-tinker'] as const;
export type GoblinTowerId = typeof GOBLIN_CARD[number];

export const pocketFactory = {interval:9, duration:12, leash:825}; // A0D0 / ANfy
export const mine = {recharge:15, fuse:2, fullRadius:250, fullDamage:1500, outerRadius:400, outerDamage:850}; // h013 / A0DB
export const sapperBlast = {radius:650, damage:375, cooldown:8}; // A0CZ
export const acidBomb = {radius:500, armor:5, damage:100, duration:20, heroDuration:10, cooldown:25, speed:700}; // A0CY
export const mirrorImage = {chance:8, duration:10}; // A0D6 summons one o01Q.
export const rocketBarrage = {chance:5, radius:300, damage:500, stun:1.25, heroStun:.01, speed:700}; // A0B9
// Both Cluster Rockets variants fire fifteen visual rockets over five damage intervals.
export const rocketVolley = {interval:.25, duration:1.25, pulses:5};
export const goblinAllies = {
  'mecha-goblin':{weapon:attack('normal',28,128,.4,0,{air:false}),style:'knight',acquire:825,speed:270,ownerKind:'goblin-factory'},
  'goblin-mirror':{weapon:attack('chaos',500,128,.3,.33),style:'knight',acquire:800,speed:522,ownerKind:'goblin-blademaster'},
} as const;

export const GOBLIN_TOWERS: Record<GoblinTowerId,TowerDefinition> = {
  'goblin-factory':{...tower('goblin-factory','Pocket Factory','h011',10,'Q',null,
    'Produces a Mecha-Goblin every nine seconds, including during preparation. The robots pursue ground enemies within 825 range of their factory for twelve seconds.'), supportRange:pocketFactory.leash},
  'goblin-sappers':tower('goblin-sappers','Sappers','o01M',75,'W',
    attack('siege',200,425,.9,.3,{projectileSpeed:1800,splash:[{radius:50,factor:1}],splashTargets:'air'}),
    'Fires at ground and air targets. Every eight seconds the squad can blast all enemies within 650 range for 375 spell damage.'),
  'goblin-minelayer':tower('goblin-minelayer','Goblin Minelayer','o01R',150,'E',
    attack('siege',20,1000,1.25,.3,{air:false,projectileSpeed:1800}),
    'At full mana a hit plants a mine under its target. Two seconds later it deals 1,500 damage within 250 range and 850 out to 400. Recharges in fifteen seconds.'),
  'goblin-shredder':tower('goblin-shredder','Shredder','o01N',225,'R',
    attack('normal',500,150,.1,.1,{splash:[{radius:75,factor:1}],splashTargets:'air'}),
    'A fast mechanical brawler. Each blow deals 500 normal damage at close range and can splash nearby fliers.'),
  'goblin-alchemist':tower('goblin-alchemist','Alchemist','o01O',400,'A',
    attack('magic',450,730,.45,.3,{sides:26,projectileSpeed:1800,splash:[{radius:150,factor:1}]}),
    'Acid Bomb coats a group of organic enemies, reducing armor by 5 and dealing 100 damage per second. Its regular magic attack also splashes.'),
  'goblin-blademaster':tower('goblin-blademaster','Goblin Blademaster','o01P',600,'S',
    attack('normal',1500,150,.05,.1,{damageBase:1498,dice:2,sides:101,projectileSpeed:0}),
    'Strikes for 1,500–1,700 normal damage. Each hit has an 8% chance to summon a mirror image that pursues enemies for ten seconds.'),
  'goblin-tinker':tower('goblin-tinker','Tinker','o01S',1050,'D',
    attack('magic',1200,800,.2,.3,{projectileSpeed:1800,splash:splashRings(80,100,120)}),
    'Rapid magic shells splash nearby enemies. Each enemy hit gives a 5% chance to call a stunning rocket barrage at its position, damaging ground targets.'),
};
export const goblinWeaponStyles: Record<GoblinTowerId,HumanTowerId> = {
  'goblin-factory':'base','goblin-sappers':'fire','goblin-minelayer':'cannon','goblin-shredder':'knight',
  'goblin-alchemist':'venom','goblin-blademaster':'knight','goblin-tinker':'siege-engine',
};
