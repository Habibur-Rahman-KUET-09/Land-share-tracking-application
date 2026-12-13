// Fills the Firebase emulators (never the real project) with made-up
// groups of all three kinds: a land group with half a year of payments and
// builder payments, a savings group, and a lottery samity.
// Run inside `firebase emulators:exec --project demo-kistify`.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

initializeApp({ projectId: 'demo-kistify' });
const auth = getAuth();
const db = getFirestore();

export const PASSWORD = 'demo-pass-123';
export const PEOPLE = [
  { uid: 'rahim', name: 'রহিম উদ্দিন', email: 'rahim@demo.kistify', phone: '+8801700000001', role: 'creator' },
  { uid: 'karim', name: 'করিম হাসান', email: 'karim@demo.kistify', phone: '+8801700000002', role: 'admin' },
  { uid: 'salma', name: 'সালমা খাতুন', email: 'salma@demo.kistify', phone: '+8801700000003', role: 'collector' },
  { uid: 'zakir', name: 'জাকির হোসেন', email: 'zakir@demo.kistify', phone: '+8801700000004', role: 'member' },
  { uid: 'nasrin', name: 'নাসরিন আক্তার', email: 'nasrin@demo.kistify', phone: '+8801700000005', role: 'member' },
];
// Someone new, with no group yet: the video starts by making one as her
// (the free plan lets each person make one group, and the others already have).
export const NEWCOMER = { uid: 'tania', name: 'তানিয়া রহমান', email: 'tania@demo.kistify', phone: '+8801700000006' };

const ts = (d) => Timestamp.fromDate(d);
const now = new Date();
// The month `back` months before this one, on `day`.
const monthAgo = (back, day = 5, hour = 11) => new Date(now.getFullYear(), now.getMonth() - back, day, hour, 0, 0);

async function seed() {
  for (const p of [...PEOPLE, NEWCOMER]) {
    await auth.createUser({ uid: p.uid, email: p.email, password: PASSWORD, displayName: p.name });
    await db.doc(`users/${p.uid}`).set({ name: p.name, phone: p.phone, email: p.email, photoUrl: null, createdAt: ts(monthAgo(7, 1)) });
  }

  // The land group: five friends, Tk 1,00,000 a month to the builder, Tk 20,000 each.
  const g = db.collection('groups').doc('purbachal');
  await g.set({
    name: 'পূর্বাচল প্লট প্রকল্প',
    groupType: 'installment',
    landLocation: 'পূর্বাচল, সেক্টর ১২, ঢাকা',
    totalLandValue: 6000000,
    totalInstallments: 60,
    monthlyTotalToBuilder: 100000,
    dueDayOfMonth: 10,
    singleManager: false,
    contributionType: 'equal',
    createdBy: 'rahim',
    createdAt: ts(monthAgo(6, 1)),
    memberIds: PEOPLE.map((p) => p.uid),
  });
  for (const p of PEOPLE) {
    await g.collection('members').doc(p.uid).set({ role: p.role, monthlyAmount: 20000, status: 'active', joinedAt: ts(monthAgo(6, 1)), exitedAt: null });
  }
  await g.collection('planHistory').add({ totalInstallments: 60, monthlyTotalToBuilder: 100000, dueDayOfMonth: 10, contributionType: 'equal', editedBy: 'rahim', editedAt: ts(monthAgo(6, 1)) });

  const methods = ['bkash', 'cash', 'bank', 'bkash', 'bkash'];
  const approver = { rahim: 'karim', karim: 'salma', salma: 'karim', zakir: 'salma', nasrin: 'salma' };
  const audit = [];
  let n = 0;
  for (let back = 5; back >= 0; back--) {
    const d = monthAgo(back, 1);
    for (const [i, p] of PEOPLE.entries()) {
      const id = `c${++n}`;
      const base = {
        memberId: p.uid, month: d.getMonth() + 1, year: d.getFullYear(), amount: 20000, method: methods[i], receiptUrl: null,
        submittedBy: p.uid, submittedAt: ts(monthAgo(back, 3 + i)), rejectReason: null, cancelledBy: null, cancelledAt: null,
        cancelReason: null, importedAt: null,
      };
      if (back === 0 && p.uid === 'nasrin') continue; // not paid yet this month
      if (back === 0 && p.uid === 'zakir') {
        await g.collection('contributions').doc(id).set({ ...base, status: 'pendingConfirmation', approvedBy: null, approvedAt: null });
        audit.push(['zakir', 'submit_contribution', 'contribution', id, 'জাকির হোসেন: ২০,০০০ টাকা জমা (বিকাশ)', base.submittedAt.toDate()]);
        continue;
      }
      if (back === 1 && p.uid === 'zakir') {
        // A wrong amount, turned back, then sent again right.
        await g.collection('contributions').doc(id + 'x').set({ ...base, amount: 2000, status: 'rejected', approvedBy: 'salma', approvedAt: ts(monthAgo(1, 5)), rejectReason: 'অংক ভুল: ২০,০০০ হবে' });
        audit.push(['salma', 'reject_contribution', 'contribution', id + 'x', 'অংক ভুল: ২০,০০০ হবে', monthAgo(1, 5)]);
      }
      const approvedAt = monthAgo(back, 6 + i, 18);
      await g.collection('contributions').doc(id).set({ ...base, status: 'approved', approvedBy: approver[p.uid], approvedAt: ts(approvedAt) });
      if (back <= 1) audit.push([approver[p.uid], 'approve_contribution', 'contribution', id, `${p.name}: ২০,০০০ টাকা অনুমোদন`, approvedAt]);
    }
    if (back >= 1) {
      const paid = monthAgo(back, 10, 13);
      const ref = await g.collection('builderPayments').add({
        amount: 100000, date: ts(paid), referenceNumber: `BRAC-${paid.getFullYear()}${String(paid.getMonth() + 1).padStart(2, '0')}10`,
        receiptUrl: null, recordedBy: 'salma', recordedAt: ts(paid), importedAt: null,
      });
      if (back <= 2) audit.push(['salma', 'record_builder_payment', 'builderPayment', ref.id, 'বিল্ডারকে ১,০০,০০০ টাকা জমা', paid]);
    }
  }
  audit.push(['rahim', 'create_group', 'group', 'purbachal', 'গ্রুপ তৈরি: পূর্বাচল প্লট প্রকল্প', monthAgo(6, 1)]);
  for (const p of PEOPLE.slice(1)) audit.push(['rahim', 'add_member', 'member', p.uid, `${p.name} যোগ হলেন`, monthAgo(6, 1, 12)]);
  for (const [actorId, action, targetType, targetId, details, at] of audit) {
    await g.collection('auditLog').add({ actorId, action, targetType, targetId, details, timestamp: ts(at) });
  }

  // A savings group: four office friends, Tk 5,000 each a month, banked.
  const s = db.collection('groups').doc('savings');
  const savers = ['karim', 'rahim', 'salma', 'zakir'];
  await s.set({
    name: 'অফিস বন্ধুদের সঞ্চয়', groupType: 'savings', landLocation: '', totalLandValue: 480000, totalInstallments: 24,
    monthlyTotalToBuilder: 20000, dueDayOfMonth: 5, singleManager: false, contributionType: 'equal', createdBy: 'karim',
    createdAt: ts(monthAgo(4, 1)), memberIds: savers,
  });
  for (const [i, uid] of savers.entries()) {
    await s.collection('members').doc(uid).set({ role: i === 0 ? 'creator' : i === 1 ? 'collector' : 'member', monthlyAmount: 5000, status: 'active', joinedAt: ts(monthAgo(4, 1)), exitedAt: null });
  }
  await s.collection('planHistory').add({ totalInstallments: 24, monthlyTotalToBuilder: 20000, dueDayOfMonth: 5, contributionType: 'equal', editedBy: 'karim', editedAt: ts(monthAgo(4, 1)) });
  for (let back = 3; back >= 0; back--) {
    const d = monthAgo(back, 1);
    for (const [i, uid] of savers.entries()) {
      await s.collection('contributions').add({
        memberId: uid, month: d.getMonth() + 1, year: d.getFullYear(), amount: 5000, method: i % 2 ? 'bkash' : 'bank', receiptUrl: null,
        submittedBy: uid, submittedAt: ts(monthAgo(back, 2 + i)), status: 'approved', approvedBy: uid === 'rahim' ? 'karim' : 'rahim',
        approvedAt: ts(monthAgo(back, 5 + i, 19)), rejectReason: null, cancelledBy: null, cancelledAt: null, cancelReason: null, importedAt: null,
      });
    }
    if (back >= 1) {
      const paid = monthAgo(back, 9, 12);
      await s.collection('builderPayments').add({
        amount: 20000, date: ts(paid), referenceNumber: `DBBL-FDR-${paid.getFullYear()}${String(paid.getMonth() + 1).padStart(2, '0')}`,
        receiptUrl: null, recordedBy: 'rahim', recordedAt: ts(paid), importedAt: null,
      });
    }
  }

  // A lottery samity: five neighbours, Tk 10,000 each; every month one of
  // them takes the whole pot. Three have had their turn; this month's draw
  // is left for the recording.
  const l = db.collection('groups').doc('somiti');
  const neighbours = ['salma', 'nasrin', 'rahim', 'karim', 'zakir'];
  await l.set({
    name: 'শান্তিনগর মহল্লা সমিতি', groupType: 'lottery', landLocation: '', totalLandValue: 0, totalInstallments: neighbours.length,
    monthlyTotalToBuilder: 50000, dueDayOfMonth: 1, singleManager: false, contributionType: 'equal', createdBy: 'salma',
    createdAt: ts(monthAgo(4, 1)), memberIds: neighbours,
  });
  for (const [i, uid] of neighbours.entries()) {
    await l.collection('members').doc(uid).set({ role: i === 0 ? 'creator' : i === 1 ? 'admin' : 'member', monthlyAmount: 10000, status: 'active', joinedAt: ts(monthAgo(4, 1)), exitedAt: null });
  }
  await l.collection('planHistory').add({ totalInstallments: neighbours.length, monthlyTotalToBuilder: 50000, dueDayOfMonth: 1, contributionType: 'equal', editedBy: 'salma', editedAt: ts(monthAgo(4, 1)) });
  const winners = { 3: 'zakir', 2: 'nasrin', 1: 'karim' };
  for (let back = 3; back >= 0; back--) {
    const d = monthAgo(back, 1);
    for (const [i, uid] of neighbours.entries()) {
      await l.collection('contributions').add({
        memberId: uid, month: d.getMonth() + 1, year: d.getFullYear(), amount: 10000, method: 'bkash', receiptUrl: null,
        submittedBy: uid, submittedAt: ts(monthAgo(back, 1, 9 + i)), status: 'approved', approvedBy: uid === 'salma' ? 'nasrin' : 'salma',
        approvedAt: ts(monthAgo(back, 2, 12 + i)), rejectReason: null, cancelledBy: null, cancelledAt: null, cancelReason: null, importedAt: null,
      });
    }
    if (winners[back]) {
      await l.collection('lotteryDraws').add({
        month: d.getMonth() + 1, year: d.getFullYear(), winnerUid: winners[back], collectedAmount: 50000, wasRandom: true,
        drawnBy: 'salma', drawnAt: ts(monthAgo(back, 3, 20)), note: null,
      });
    }
  }

  console.log(`seeded: ${PEOPLE.length} people, ${n} months×members, ${audit.length} log entries`);
}

if (import.meta.url === `file://${process.argv[1]}`) await seed();
export { seed };
