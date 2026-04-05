export interface Course {
  id: string;
  name: string;
  category: 'เทคนิค' | 'บริการ' | 'บริหาร' | 'ความปลอดภัย';
  month: number; // 1-12
  description: string;
  costPerPerson: number;
  otherCosts: number; // e.g., venue, food
  status: 'วางแผน' | 'อนุมัติแล้ว' | 'เสร็จสิ้น' | 'ยื่นกรมแล้ว';
  criteria: string;
  completionDate?: string; // ISO format
  traineeIds?: string[];
}

export interface Employee {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  branch: string;
  position: string;
}

export interface TrainingSelection {
  courseId: string;
  employeeIds: string[];
  selectionCriteria: string;
}

export const BRANCHES = [
  'ศรีนครินทร์',
  'ราชพฤกษ์',
  'วิภาวดี',
  'บางนา',
  'พัทยา',
  'ภูเก็ต'
];

export const MOCK_COURSES: Course[] = [
  {
    id: '1',
    name: 'การบำรุงรักษาระบบเบรกขั้นสูง',
    category: 'เทคนิค',
    month: 5,
    description: 'เจาะลึกระบบ ABS สมัยใหม่และระบบเบรกอิเล็กทรอนิกส์สำหรับรถยนต์ไฮบริด',
    costPerPerson: 2500,
    otherCosts: 5000,
    status: 'วางแผน',
    criteria: 'ช่างเทคนิคที่มีประสบการณ์ > 2 ปี'
  },
  {
    id: '2',
    name: 'ความเป็นเลิศด้านการบริการลูกค้า',
    category: 'บริการ',
    month: 6,
    description: 'การรับมือกับลูกค้าที่รับมือยากและการปรับปรุงมาตรฐานการให้บริการ',
    costPerPerson: 1500,
    otherCosts: 3000,
    status: 'อนุมัติแล้ว',
    criteria: 'พนักงานส่วนหน้าทั้งหมด'
  },
  {
    id: '3',
    name: 'ความปลอดภัยและการจัดการแบตเตอรี่ EV',
    category: 'ความปลอดภัย',
    month: 8,
    description: 'ระเบียบปฏิบัติเพื่อความปลอดภัยในการจัดการแบตเตอรี่แรงดันสูงในรถยนต์ไฟฟ้า',
    costPerPerson: 4000,
    otherCosts: 8000,
    status: 'วางแผน',
    criteria: 'ช่างเทคนิคอาวุโส'
  },
  {
    id: '4',
    name: 'พื้นฐานการปรับจูนเครื่องยนต์',
    category: 'เทคนิค',
    month: 3,
    description: 'การปรับจูนเครื่องยนต์ขั้นพื้นฐานสำหรับช่างเทคนิคใหม่',
    costPerPerson: 2000,
    otherCosts: 4000,
    status: 'เสร็จสิ้น',
    criteria: 'ช่างเทคนิคใหม่',
    completionDate: '2024-03-15'
  }
];

export const MOCK_EMPLOYEES: Employee[] = [
  { id: 'e1', employeeId: 'AB001', firstName: 'สมชาย', lastName: 'สุขดี', branch: 'ศรีนครินทร์', position: 'ช่างเทคนิคอาวุโส' },
  { id: 'e2', employeeId: 'AB002', firstName: 'สมศักดิ์', lastName: 'ใจดี', branch: 'วิภาวดี', position: 'ช่างเทคนิค' },
  { id: 'e3', employeeId: 'AB003', firstName: 'วิชัย', lastName: 'รักไทย', branch: 'บางนา', position: 'ที่ปรึกษาด้านบริการ' },
  { id: 'e4', employeeId: 'AB004', firstName: 'อนงค์', lastName: 'มณี', branch: 'ศรีนครินทร์', position: 'ผู้จัดการสาขา' },
  { id: 'e5', employeeId: 'AB005', firstName: 'กิตติ', lastName: 'พร', branch: 'ราชพฤกษ์', position: 'ช่างเทคนิค' },
];
