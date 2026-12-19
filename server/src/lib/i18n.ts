import type { Request } from 'express';

export type Lang = 'th' | 'en';

// API error messages. Routes throw a key; the error handler translates it for the client's language.
const messages = {
  apiNotFound: { th: 'ไม่พบ API นี้', en: 'API not found' },
  invalidInput: { th: 'ข้อมูลไม่ถูกต้อง ({field})', en: 'Invalid input ({field})' },
  invalidReference: { th: 'ไม่พบข้อมูลที่อ้างถึง (อาจถูกลบไปแล้ว)', en: 'A referenced record does not exist (it may have been deleted)' },
  duplicate: { th: 'มีข้อมูลนี้อยู่แล้ว', en: 'This record already exists' },
  actualEndBeforeStart: { th: 'วันเสร็จจริงต้องไม่ก่อนวันเริ่มจริง', en: 'Actual finish cannot be before actual start' },
  completeParentManagerOnly: { th: 'เฉพาะผู้จัดการโปรเจกต์เท่านั้นที่ปิดงานหลักได้', en: 'Only project managers can complete a task that has sub-tasks' },
  invalidDate: { th: 'วันที่ไม่ถูกต้อง (รูปแบบ YYYY-MM-DD ปี 2000-2100)', en: 'Invalid date (use YYYY-MM-DD, years 2000-2100)' },
  passwordTooShort: { th: 'กรุณาใส่รหัสผ่าน', en: 'Please enter a password' },
  usernameTooShort: { th: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร', en: 'Username must be at least 3 characters' },
  usernameChars: { th: 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z, 0-9 และ . _ -', en: 'Username may only contain a-z, 0-9 and . _ -' },
  notAuthenticated: { th: 'กรุณาเข้าสู่ระบบ', en: 'Please log in' },
  sessionExpired: { th: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', en: 'Session expired, please log in again' },
  accountInactive: { th: 'บัญชีนี้ถูกปิดใช้งาน', en: 'This account is disabled' },
  passwordChangeRequired: { th: 'กรุณาเปลี่ยนรหัสผ่านก่อนใช้งาน', en: 'Please change your password first' },
  permissionDenied: { th: 'คุณไม่มีสิทธิ์ทำรายการนี้', en: 'You do not have permission to do this' },
  notFound: { th: 'ไม่พบข้อมูล', en: 'Record not found' },
  inUse: { th: 'ข้อมูลนี้ถูกใช้งานอยู่', en: 'This record is still in use' },
  serverError: { th: 'เกิดข้อผิดพลาดในระบบ', en: 'Internal server error' },
  invalidCredentials: { th: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', en: 'Invalid username or password' },
  usernameTaken: { th: 'ชื่อผู้ใช้นี้ถูกใช้แล้ว', en: 'Username is already taken' },
  currentPasswordWrong: { th: 'รหัสผ่านปัจจุบันไม่ถูกต้อง', en: 'Current password is incorrect' },
  passwordUnchanged: { th: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม', en: 'New password must differ from the current one' },
  departmentNameRequired: { th: 'กรุณาระบุชื่อแผนก', en: 'Department name is required' },
  departmentExists: { th: 'มีแผนกชื่อนี้แล้ว', en: 'A department with this name already exists' },
  departmentHasPics: {
    th: 'แผนกนี้มี PIC สังกัดอยู่ {count} คน ให้ปิดใช้งานแทนการลบ',
    en: '{count} PIC(s) belong to this department. Disable it instead of deleting',
  },
  planChangeReasonRequired: { th: 'กรุณาระบุเหตุผลในการปรับแผน', en: 'Please give a reason for changing the plan' },
  holidayExists: { th: 'วันนี้ถูกตั้งเป็นวันหยุดแล้ว', en: 'This date is already a holiday' },
  repeatUntilBeforeStart: { th: 'วันสิ้นสุดการซ้ำต้องไม่ก่อนวันเริ่ม', en: 'The repeat end date cannot be before the start date' },
  nameRequired: { th: 'กรุณาระบุชื่อ', en: 'Name is required' },
  invalidEmail: { th: 'อีเมลไม่ถูกต้อง', en: 'Invalid email address' },
  userAlreadyLinked: { th: 'บัญชีผู้ใช้นี้ผูกกับ PIC "{name}" อยู่แล้ว', en: 'This user account is already linked to PIC "{name}"' },
  picInUse: {
    th: 'PIC นี้ยังรับผิดชอบโปรเจกต์หรืองานอยู่ ให้ปิดใช้งานแทนการลบ',
    en: 'This PIC is still assigned to projects or tasks. Disable it instead of deleting',
  },
  projectNameRequired: { th: 'กรุณาระบุชื่อโปรเจกต์', en: 'Project name is required' },
  taskNameRequired: { th: 'กรุณาระบุชื่องาน', en: 'Task name is required' },
  endBeforeStart: { th: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม', en: 'End date cannot be before start date' },
  actualEndRequiredWhenDone: { th: 'งานที่เสร็จแล้วต้องมีวันที่เสร็จจริง หากต้องการเปิดงานใหม่ ให้ลดความคืบหน้าลงก่อน', en: 'A finished task needs an actual end date. To reopen it, lower its progress first' },
  useChangePasswordForSelf: { th: 'เปลี่ยนรหัสผ่านของตัวเองได้ที่หน้า "เปลี่ยนรหัสผ่าน"', en: 'Change your own password on the Change password page' },
  badRequest: { th: 'ข้อมูลที่ส่งมาไม่ถูกต้อง', en: 'The request could not be read' },
  bodyTooLarge: { th: 'ข้อมูลที่ส่งมามีขนาดใหญ่เกินไป', en: 'The request is too large' },
  taskNotFound: { th: 'ไม่พบงาน', en: 'Task not found' },
  attachmentEmpty: { th: 'ไฟล์ว่างเปล่า', en: 'The file is empty' },
  attachmentNameRequired: { th: 'ไม่พบชื่อไฟล์', en: 'The file has no name' },
  attachmentNotFound: { th: 'ไม่พบไฟล์แนบ', en: 'Attachment not found' },
  attachmentNotYours: { th: 'ลบได้เฉพาะไฟล์ที่คุณแนบเอง', en: 'You can only remove files you attached' },
  routineNotDueYet: { th: 'ยังไม่ถึงกำหนดของรอบนี้ ทำเครื่องหมายล่วงหน้าไม่ได้', en: 'This round is not due yet, so it cannot be ticked in advance' },
  taskCancelled: { th: 'งานนี้ถูกยกเลิกแล้ว กู้คืนงานก่อนจึงจะอัปเดตความคืบหน้าได้', en: 'This task is cancelled. Restore it before updating its progress.' },
  taskNotCancelled: { th: 'งานนี้ไม่ได้ถูกยกเลิก', en: 'This task is not cancelled' },
  taskAlreadyDone: { th: 'งานที่เสร็จแล้วยกเลิกไม่ได้', en: 'A finished task cannot be cancelled' },
  cancelReasonRequired: { th: 'กรุณาระบุเหตุผลที่ยกเลิก', en: 'Please give a reason for cancelling' },
  parentCancelled: { th: 'งานหลักถูกยกเลิกแล้ว เพิ่มงานย่อยไม่ได้', en: 'The parent task is cancelled, so sub-tasks cannot be added' },
  projectLocked: { th: 'โปรเจกต์นี้ปิดแล้ว (เสร็จสิ้นหรือเก็บถาวร) เปลี่ยนสถานะกลับเป็นดำเนินการก่อนจึงจะแก้ไขได้', en: 'This project is closed (done or archived). Set it back to Active to change it' },
  newProjectStatus: { th: 'โปรเจกต์ใหม่เริ่มได้เฉพาะสถานะดำเนินการหรือพักไว้', en: 'A new project can only start as Active or On hold' },
  projectHasOpenTasks: { th: 'ยังมีงานค้าง {n} งาน ให้ทำเสร็จหรือยกเลิกก่อนปิดโปรเจกต์', en: '{n} task(s) are still open. Finish or cancel them before closing the project' },
  invalidAssignee: { th: 'ผู้รับผิดชอบบางคนไม่มีอยู่หรือถูกปิดใช้งานแล้ว', en: 'Some assignees do not exist or are inactive' },
  noWorkingDays: { th: 'ช่วงแผนนี้ไม่มีวันทำงานเลย (ตรงกับวันหยุดทั้งหมด) เลือกช่วงวันอื่น', en: 'This plan has no working days (it falls entirely on days off). Pick other dates' },
  actualInFuture: { th: 'วันที่จริงต้องไม่เกินวันนี้', en: 'Actual dates cannot be later than today' },
  actualStartRequired: { th: 'งานที่เริ่มแล้วต้องมีวันเริ่มจริง ถ้าต้องการล้าง ให้ตั้งความคืบหน้าเป็น 0%', en: 'Started work needs an actual start. To clear it, set the progress to 0%' },
  taskAlreadyCancelled: { th: 'งานนี้ถูกยกเลิกไปแล้ว (เก็บเหตุผลเดิมไว้)', en: 'This task is already cancelled (the original reason is kept)' },
  taskAlreadyComplete: { th: 'งานนี้เสร็จแล้ว', en: 'This task is already done' },
  routineAssignSelfOnly: { th: 'ผู้ใช้ทั่วไปกำหนด Routine ให้ตัวเองได้เท่านั้น', en: 'Regular users can only assign routines to themselves' },
  routinePaused: { th: 'Routine นี้หยุดไว้อยู่ เปิดใช้งานก่อนจึงจะติ๊กได้', en: 'This routine is paused. Resume it before ticking rounds' },
  projectNameTaken: { th: 'มีโปรเจกต์ชื่อนี้อยู่แล้ว', en: 'A project with this name already exists' },
  ownerRoleNeeded: { th: 'ผู้ใช้นี้เป็นเจ้าของ {count} โปรเจกต์ ให้โอนโปรเจกต์ให้คนอื่นก่อนเปลี่ยนบทบาท', en: 'This user owns {count} project(s). Transfer them to someone else before changing the role' },
  parentValuesDerived: { th: 'วันที่และความคืบหน้าของงานหลักคำนวณจากงานย่อย ให้แก้ที่งานย่อยแทน', en: "A parent task's dates and progress come from its sub-tasks; change the sub-tasks instead" },
  parentNotFound: { th: 'ไม่พบงานหลัก', en: 'Parent task not found' },
  progressOnlyOwnTasks: {
    th: 'คุณอัปเดตได้เฉพาะ Progress ของงานที่ตัวเองรับผิดชอบ',
    en: 'You can only update progress on tasks assigned to you',
  },
  completeOnlyOwnTasks: { th: 'คุณจบงานได้เฉพาะงานที่ตัวเองรับผิดชอบ', en: 'You can only complete tasks assigned to you' },
  cannotDemoteSelf: {
    th: 'ไม่สามารถลดสิทธิ์หรือปิดใช้งานบัญชีของตัวเองได้',
    en: 'You cannot demote or disable your own account',
  },
  cannotDeleteSelf: { th: 'ไม่สามารถลบบัญชีของตัวเองได้', en: 'You cannot delete your own account' },
  userOwnsProjects: {
    th: 'ผู้ใช้นี้เป็นเจ้าของ {count} โปรเจกต์ ให้ปิดใช้งานแทนการลบ',
    en: 'This user owns {count} project(s). Disable the account instead of deleting',
  },
  projectNotFound: { th: 'ไม่พบโปรเจกต์ หรือคุณไม่มีสิทธิ์เข้าถึง', en: 'Project not found or you do not have access' },
  ownerOnly: {
    th: 'เฉพาะเจ้าของโปรเจกต์ ผู้จัดการร่วม หรือ Admin เท่านั้นที่แก้ไขได้',
    en: 'Only the project owner, a co-manager or an admin can change this',
  },
  ownerOrAdminOnly: {
    th: 'เฉพาะเจ้าของโปรเจกต์หรือ Admin เท่านั้นที่ทำได้',
    en: 'Only the project owner or an admin can do this',
  },
  invalidOwner: { th: 'เจ้าของโปรเจกต์ต้องเป็น PM หรือ Admin ที่ใช้งานอยู่', en: 'The new owner must be an active PM or admin' },
  invalidManager: {
    th: 'ผู้จัดการร่วมต้องเป็นผู้ใช้ที่ใช้งานอยู่และไม่ใช่ Executive',
    en: 'Co-managers must be active users who are not Executives',
  },
  routineNotFound: { th: 'ไม่พบงานประจำ หรือคุณไม่มีสิทธิ์เข้าถึง', en: 'Routine not found or you do not have access' },
  routineOwnerOnly: { th: 'เฉพาะผู้สร้างงานประจำหรือ Admin เท่านั้นที่แก้ไขได้', en: 'Only the routine owner or an admin can change this' },
  routineRuleInvalid: {
    th: 'รอบทำซ้ำไม่ถูกต้อง: รายสัปดาห์ต้องเลือกวัน รายเดือนต้องเลือกวันที่ และวันสิ้นสุดต้องไม่ก่อนวันเริ่ม',
    en: 'Invalid repeat: pick weekdays for weekly, a day for monthly, and an end date on or after the start',
  },
  routineNotDue: { th: 'วันที่นี้ไม่ใช่วันครบกำหนดของงานประจำนี้', en: 'This date is not a due date of the routine' },
  readOnlyRole: { th: 'บัญชี Executive ดูได้อย่างเดียว แก้ไขไม่ได้', en: 'Executive accounts are read-only' },
  registrationClosed: {
    th: 'ปิดการสมัครสมาชิกอยู่ กรุณาติดต่อ Admin เพื่อขอบัญชี',
    en: 'Sign-up is turned off. Ask an admin for an account',
  },
  // Excel export
  'xls.sheet': { th: 'แผนงาน', en: 'Plan' },
  'xls.project': { th: 'โปรเจกต์', en: 'Project' },
  'xls.exportedAt': { th: 'ส่งออกเมื่อ', en: 'Exported at' },
  'xls.no': { th: 'ลำดับ', en: 'No' },
  'xls.task': { th: 'งาน', en: 'Task' },
  'xls.pic': { th: 'ผู้รับผิดชอบ', en: 'PIC' },
  'xls.department': { th: 'แผนก', en: 'Department' },
  'xls.planStart': { th: 'Plan เริ่ม', en: 'Plan start' },
  'xls.planEnd': { th: 'Plan สิ้นสุด', en: 'Plan end' },
  'xls.workingDays': { th: 'วันทำงาน', en: 'Working days' },
  'xls.actualStart': { th: 'Actual เริ่ม', en: 'Actual start' },
  'xls.actualEnd': { th: 'Actual สิ้นสุด', en: 'Actual end' },
  'xls.ongoingNote': { th: 'ยังไม่เสร็จ: นับถึงวันนี้', en: 'Ongoing: counted up to today' },
  'xls.progress': { th: 'ความคืบหน้า', en: 'Progress' },
  'xls.status': { th: 'สถานะ', en: 'Status' },
  'xls.baselineStart': { th: 'Baseline เริ่ม', en: 'Baseline start' },
  'xls.baselineEnd': { th: 'Baseline สิ้นสุด', en: 'Baseline end' },
  'xls.slip': { th: 'เลื่อน (วัน)', en: 'Slip (days)' },
  'xls.subTasks': { th: 'งานย่อย / สถานะ', en: 'Sub-tasks' },
  'xls.remark': { th: 'หมายเหตุ', en: 'Remark' },
  'xls.files': { th: 'ไฟล์แนบ', en: 'Attached files' },
  'xls.cancelled': { th: 'ยกเลิก', en: 'Cancelled' },
  'xls.auto.completed': { th: 'เสร็จแล้ว', en: 'Completed' },
  'xls.auto.completedLate': { th: 'เสร็จแล้ว ช้า {n} วัน', en: 'Completed, {n} day(s) late' },
  'xls.auto.delayedDays': { th: 'ล่าช้า {n} วัน', en: 'Delayed {n} day(s)' },
  'xls.auto.leafInProgress': { th: 'กำลังทำ', en: 'In progress' },
  'xls.auto.leafNotStarted': { th: 'ยังไม่เริ่ม', en: 'Not started' },
  'xls.auto.done': { th: 'เสร็จ {n}', en: '{n} done' },
  'xls.auto.doneLate': { th: 'เสร็จช้า {n}', en: '{n} done late' },
  'xls.auto.delayed': { th: 'ล่าช้า {n}', en: '{n} delayed' },
  'xls.auto.inProgress': { th: 'กำลังทำ {n}', en: '{n} in progress' },
  'xls.auto.notStarted': { th: 'ยังไม่เริ่ม {n}', en: '{n} not started' },
  'xls.auto.cancelled': { th: 'ยกเลิก {n}', en: '{n} cancelled' },
  'xls.auto.cancelledDeeper': { th: 'ยกเลิกในชั้นย่อยลงไป {n}', en: '{n} cancelled further down' },
  'status.DONE': { th: 'เสร็จแล้ว', en: 'Done' },
  'status.DONE_LATE': { th: 'เสร็จช้ากว่าแผน', en: 'Done late' },
  'status.DONE_PARTIAL': { th: 'เสร็จ (มีงานย่อยยกเลิก)', en: 'Done (some cancelled)' },
  'status.DELAYED': { th: 'ล่าช้า', en: 'Delayed' },
  'status.IN_PROGRESS': { th: 'กำลังทำ', en: 'In progress' },
  'status.NOT_STARTED': { th: 'ยังไม่เริ่ม', en: 'Not started' },
  'status.CANCELLED': { th: 'ยกเลิก', en: 'Cancelled' },
} satisfies Record<string, Record<Lang, string>>;

export type MessageKey = keyof typeof messages;

export function requestLang(req: Request): Lang {
  return req.headers['accept-language']?.toLowerCase().startsWith('th') ? 'th' : 'en';
}

/** Translates a message key; anything that is not a key (e.g. a library message) is returned as-is. */
export function isMessageKey(value: string): boolean {
  return Object.prototype.hasOwnProperty.call(messages, value);
}

export function translate(keyOrText: string, lang: Lang, params: Record<string, string | number> = {}): string {
  const entry = (messages as Record<string, Record<Lang, string>>)[keyOrText];
  const text = entry ? entry[lang] : keyOrText;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}
