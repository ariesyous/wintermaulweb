import type prompts from '../../scripts/combat-prompts.json';

export type SoundId = keyof typeof prompts;
export type Chime = 'build' | 'start' | 'leak' | 'click';
export type CombatSound = Exclude<SoundId,Chime>;

// Rotate performances only after a cue is admitted to the mix. All takes of a
// weapon share the same voice budget and the simulation never consumes audio RNG.
export const takes: Partial<Record<CombatSound, readonly CombatSound[]>> = {
  bow:['bow','bow2','bow3'], shaftHit:['shaftHit','shaftHit2'], chaosAxe:['chaosAxe','chaosAxe2','chaosAxe3'],
  cannon:['cannon','cannon2'], shellImpact:['shellImpact','shellImpact2'], blast:['blast','blast2'],
  lightning:['lightning','lightning2'], arcJump:['arcJump','arcJump2'],
  spiritFall:['spiritFall','spiritFall2'], bodyFall:['bodyFall','bodyFall2'],
};

export const commandGain: Record<Chime,number> = {build:.24,start:.29,leak:.32,click:.16};
