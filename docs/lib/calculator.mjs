// Saturn 1 Megapool vs. Legacy Minipool Economics & Migration Simulator
// Grounded in live on-chain Rocket Pool Saturn 1 commission splits and bond mechanics.

export const VALIDATOR_ETH = 32;

export function calculateBondSchedule(validatorCount, reducedBondEth = 4, reducedSlots = 2, baseBondEth = 8) {
  const count = Math.max(1, Math.floor(Number(validatorCount) || 1));
  const reduced = Math.min(count, Math.max(0, Math.floor(Number(reducedSlots) || 0)));
  const standard = Math.max(0, count - reduced);
  const totalBondEth = reduced * reducedBondEth + standard * baseBondEth;
  const totalStakedEth = count * VALIDATOR_ETH;
  const borrowedEth = Math.max(0, totalStakedEth - totalBondEth);
  const avgBondEth = totalBondEth / count;
  return {
    validatorCount: count,
    reducedCount: reduced,
    standardCount: standard,
    totalBondEth,
    borrowedEth,
    totalStakedEth,
    avgBondEth,
    leverageRatio: totalStakedEth / totalBondEth,
  };
}

export function simulateNodeEconomics({
  ethCapital = 16,
  baseEthAprPct = 3.2,
  nodeSharePct = 5.0,
  voterSharePct = 9.0,
  legacyCommissionPct = 14.0,
  rplStaked = 0,
  rplEthPrice = 0.00065,
  migrationGasEth = 0.015,
  exitQueueDays = 6,
  reducedBondEth = 4,
  reducedSlots = 2,
  baseBondEth = 8,
} = {}) {
  const capital = Math.max(4, Number(ethCapital) || 16);
  const baseApr = Math.max(0.1, Number(baseEthAprPct) || 3.2) / 100;
  const nodeShare = Math.max(0, Number(nodeSharePct) || 5.0) / 100;
  const voterShare = Math.max(0, Number(voterSharePct) || 9.0) / 100;
  const legacyComm = Math.max(0, Number(legacyCommissionPct) || 14.0) / 100;

  // 1. Saturn 1 Megapool: allocate reduced bond slots first, then baseBondEth
  let megaValidators = 0;
  let remaining = capital;
  for (let i = 0; i < reducedSlots && remaining >= reducedBondEth; i++) {
    megaValidators += 1;
    remaining -= reducedBondEth;
  }
  while (remaining >= baseBondEth) {
    megaValidators += 1;
    remaining -= baseBondEth;
  }
  const megaUsedEth = capital - remaining;
  const megaBorrowed = megaValidators * VALIDATOR_ETH - megaUsedEth;
  const megaOwnYield = megaUsedEth * baseApr;
  const megaCommYield = megaBorrowed * baseApr * nodeShare;
  // Vote-eligible RPL share boost estimate (proportional to staked RPL value capped at 10% borrowed ETH)
  const rplValueEth = Math.max(0, Number(rplStaked) || 0) * Math.max(0, Number(rplEthPrice) || 0);
  const voteEligibleRatio = megaBorrowed > 0 ? Math.min(1, rplValueEth / (megaBorrowed * 0.1)) : 0;
  const megaVoterBoostEth = megaBorrowed * baseApr * voterShare * 0.35 * voteEligibleRatio;
  const megaAnnualEth = megaOwnYield + megaCommYield + megaVoterBoostEth;
  const megaAprPct = megaUsedEth > 0 ? (megaAnnualEth / megaUsedEth) * 100 : 0;

  // 2. Legacy 8 ETH Minipools
  const mini8Count = Math.floor(capital / 8);
  const mini8UsedEth = mini8Count * 8;
  const mini8Borrowed = mini8Count * (VALIDATOR_ETH - 8);
  const mini8AnnualEth = mini8UsedEth * baseApr + mini8Borrowed * baseApr * legacyComm;
  const mini8AprPct = mini8UsedEth > 0 ? (mini8AnnualEth / mini8UsedEth) * 100 : 0;

  // 3. Legacy 16 ETH Minipools
  const mini16Count = Math.floor(capital / 16);
  const mini16UsedEth = mini16Count * 16;
  const mini16Borrowed = mini16Count * (VALIDATOR_ETH - 16);
  const mini16AnnualEth = mini16UsedEth * baseApr + mini16Borrowed * baseApr * legacyComm;
  const mini16AprPct = mini16UsedEth > 0 ? (mini16AnnualEth / mini16UsedEth) * 100 : 0;

  // 4. Solo Staking (32 ETH) or rETH Liquid Staking baseline
  const rethNetApr = baseApr * (1 - (nodeShare + voterShare));
  const rethAnnualEth = capital * rethNetApr;
  const rethAprPct = rethNetApr * 100;

  // Migration break-even from Legacy 16 ETH minipool (or passive rETH if capital < 16 ETH) to Saturn 1 Megapool
  const baselineLabel = mini16Count > 0 ? "16 ETH minipool" : "passive rETH";
  const baselineAnnual = mini16Count > 0 ? mini16AnnualEth : rethAnnualEth;
  const annualDeltaEth = megaAnnualEth - baselineAnnual;
  const downtimeCostEth = (baselineAnnual / 365) * Math.max(0, Number(exitQueueDays) || 0);
  const totalMigrationCostEth = Math.max(0, Number(migrationGasEth) || 0) + downtimeCostEth;
  const breakEvenDays = annualDeltaEth > 0.0001
    ? Math.ceil((totalMigrationCostEth / annualDeltaEth) * 365)
    : null;

  return {
    inputs: {
      ethCapital: capital,
      baseEthAprPct: baseApr * 100,
      nodeSharePct: nodeShare * 100,
      voterSharePct: voterShare * 100,
      legacyCommissionPct: legacyComm * 100,
      rplStaked: Number(rplStaked) || 0,
      rplValueEth,
    },
    megapool: {
      validators: megaValidators,
      usedEth: megaUsedEth,
      idleEth: remaining,
      borrowedEth: megaBorrowed,
      annualEth: megaAnnualEth,
      aprPct: megaAprPct,
      voterBoostEth: megaVoterBoostEth,
    },
    minipool8: {
      validators: mini8Count,
      usedEth: mini8UsedEth,
      idleEth: capital - mini8UsedEth,
      borrowedEth: mini8Borrowed,
      annualEth: mini8AnnualEth,
      aprPct: mini8AprPct,
    },
    minipool16: {
      validators: mini16Count,
      usedEth: mini16UsedEth,
      idleEth: capital - mini16UsedEth,
      borrowedEth: mini16Borrowed,
      annualEth: mini16AnnualEth,
      aprPct: mini16AprPct,
    },
    reth: {
      usedEth: capital,
      annualEth: rethAnnualEth,
      aprPct: rethAprPct,
    },
    migration: {
      baselineLabel,
      annualDeltaEth,
      downtimeCostEth,
      totalMigrationCostEth,
      breakEvenDays,
    },
  };
}
