import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  LayoutDashboard, 
  CalendarRange, 
  Users, 
  Calculator, 
  BookOpen, 
  ChevronRight, 
  Plus, 
  Search, 
  Info, 
  TrendingUp, 
  ShieldCheck, 
  FileText,
  AlertCircle,
  Menu,
  X,
  LogOut,
  Download,
  Loader2
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { format, differenceInDays, addDays, parseISO } from 'date-fns';
import { th } from 'date-fns/locale';
import { cn } from './lib/utils';
import { BRANCHES, type Course, type Employee } from './types';
import { GoogleGenAI } from "@google/genai";
import { auth, db, loginWithGoogle, logout, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, onSnapshot, query, where, addDoc, updateDoc, doc, setDoc, getDocs } from 'firebase/firestore';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

// Initialize AI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'planner' | 'trainees' | 'tax' | 'dsd'>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [submittingCourse, setSubmittingCourse] = useState<Course | null>(null);
  const [showST1Preview, setShowST1Preview] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedTraineeIds, setSelectedTraineeIds] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterBranch, setFilterBranch] = useState('all');
  const [filterPosition, setFilterPosition] = useState('all');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [isSavingTrainees, setIsSavingTrainees] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const st1Ref = useRef<HTMLDivElement>(null);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
      if (!u) setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Data Listeners
  useEffect(() => {
    if (!user) return;

    setIsLoading(true);
    const qCourses = query(collection(db, 'courses'), where('createdBy', '==', user.uid));
    const unsubCourses = onSnapshot(qCourses, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Course));
      setCourses(docs);
      setIsLoading(false);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'courses'));

    const unsubEmployees = onSnapshot(collection(db, 'employees'), (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Employee));
      setEmployees(docs);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'employees'));

    return () => {
      unsubCourses();
      unsubEmployees();
    };
  }, [user]);

  // Sync selected trainees when course changes
  useEffect(() => {
    if (selectedCourseId) {
      const course = courses.find(c => c.id === selectedCourseId);
      setSelectedTraineeIds(course?.traineeIds || []);
    } else {
      setSelectedTraineeIds([]);
    }
  }, [selectedCourseId, courses]);

  // Seed initial data if empty
  useEffect(() => {
    if (user && isAuthReady && courses.length === 0 && !isLoading) {
      const seedData = async () => {
        const { MOCK_COURSES, MOCK_EMPLOYEES } = await import('./types');
        
        // Seed Courses
        for (const c of MOCK_COURSES) {
          const { id, ...data } = c;
          await addDoc(collection(db, 'courses'), { ...data, createdBy: user.uid });
        }

        // Seed Employees (only if empty)
        const empSnap = await getDocs(collection(db, 'employees'));
        if (empSnap.empty) {
          for (const e of MOCK_EMPLOYEES) {
            const { id, ...data } = e;
            await setDoc(doc(db, 'employees', id), data);
          }
        }
      };
      seedData();
    }
  }, [user, isAuthReady, courses.length, isLoading]);

  // Tax Calculation Logic (200% deduction)
  const calculateTaxSavings = (course: Course, traineeCount: number) => {
    const totalCost = (course.costPerPerson * traineeCount) + course.otherCosts;
    const additionalDeduction = totalCost; // The extra 100% (total 200%)
    const taxRate = 0.20; // Standard corporate tax in Thailand
    return additionalDeduction * taxRate;
  };

  const totalBudget = useMemo(() => {
    return courses.reduce((acc, c) => acc + (c.costPerPerson * 10) + c.otherCosts, 0); // Assuming 10 trainees avg
  }, [courses]);

  const totalTaxSavings = useMemo(() => {
    return courses.reduce((acc, c) => acc + calculateTaxSavings(c, 10), 0);
  }, [courses]);

  const handleDSDSubmit = async (courseId: string) => {
    try {
      await updateDoc(doc(db, 'courses', courseId), { status: 'ยื่นกรมแล้ว' });
      setSubmittingCourse(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `courses/${courseId}`);
    }
  };

  const handleDownloadPDF = async () => {
    if (!st1Ref.current) return;
    
    const canvas = await html2canvas(st1Ref.current, {
      scale: 2,
      useCORS: true,
      logging: false,
    });
    
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const imgProps = pdf.getImageProperties(imgData);
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
    
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(`ST1_Form_${submittingCourse?.name || 'document'}.pdf`);
  };

  const renderST1Form = (course: Course) => {
    return (
      <div className="bg-white p-10 border-2 border-gray-800 text-black font-serif max-w-4xl mx-auto shadow-2xl animate-in zoom-in-95">
        <div ref={st1Ref} className="p-4">
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold underline">แบบ สท. 1</h1>
            <p className="text-lg font-bold">คำขอรับรองหลักสูตรและค่าใช้จ่ายในการฝึกอบรมฝีมือแรงงาน</p>
            <p className="text-sm">ตามพระราชบัญญัติส่งเสริมการพัฒนาฝีมือแรงงาน พ.ศ. 2545</p>
          </div>

          <div className="space-y-4 text-sm">
            <div className="flex justify-end gap-4">
              <span>เลขที่รับ........................</span>
              <span>วันที่............................</span>
            </div>

            <div className="space-y-2">
              <p><strong>1. ข้อมูลสถานประกอบกิจการ:</strong> บริษัท ออโต้แบคส์ (ประเทศไทย) จำกัด</p>
              <p>เลขประจำตัวผู้เสียภาษี: 01055XXXXXXXX</p>
            </div>

            <div className="space-y-2">
              <p><strong>2. ข้อมูลหลักสูตร:</strong> {course.name}</p>
              <p>ประเภทการฝึกอบรม: {course.category}</p>
              <p>ระยะเวลาการฝึก: {course.completionDate ? format(parseISO(course.completionDate), 'dd MMMM yyyy', { locale: th }) : 'ไม่มีข้อมูล'}</p>
            </div>

            <div className="space-y-2">
              <p><strong>3. รายละเอียดค่าใช้จ่าย:</strong></p>
              <table className="w-full border-collapse border border-black">
                <thead>
                  <tr>
                    <th className="border border-black p-1">รายการ</th>
                    <th className="border border-black p-1">จำนวนเงิน (บาท)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black p-1">ค่าตอบแทนวิทยากร/ค่าธรรมเนียม</td>
                    <td className="border border-black p-1 text-right">{(course.costPerPerson * 10).toLocaleString()}</td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1">ค่าใช้จ่ายอื่นๆ (สถานที่/อาหาร)</td>
                    <td className="border border-black p-1 text-right">{course.otherCosts.toLocaleString()}</td>
                  </tr>
                  <tr className="font-bold">
                    <td className="border border-black p-1">รวมทั้งสิ้น</td>
                    <td className="border border-black p-1 text-right">{((course.costPerPerson * 10) + course.otherCosts).toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="pt-12 flex justify-between">
              <div className="text-center space-y-8">
                <p>(ลงชื่อ)...........................................................</p>
                <p>(...........................................................)</p>
                <p>ผู้ยื่นคำขอ</p>
              </div>
              <div className="text-center space-y-8">
                <p>(ลงชื่อ)...........................................................</p>
                <p>(...........................................................)</p>
                <p>เจ้าหน้าที่ผู้รับคำขอ</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 flex justify-center gap-4 no-print">
          <button 
            onClick={handleDownloadPDF}
            className="bg-orange-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-orange-700 transition-colors flex items-center gap-2"
          >
            <Download size={18} />
            ดาวน์โหลด PDF
          </button>
          <button 
            onClick={() => window.print()}
            className="bg-gray-900 text-white px-6 py-2 rounded-lg font-bold hover:bg-black transition-colors"
          >
            พิมพ์แบบฟอร์ม
          </button>
          <button 
            onClick={() => setShowST1Preview(false)}
            className="bg-gray-200 text-gray-700 px-6 py-2 rounded-lg font-bold hover:bg-gray-300 transition-colors"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    );
  };

  const renderDashboard = () => {
    const chartData = courses.map(c => ({
      name: c.name.substring(0, 15) + '...',
      cost: (c.costPerPerson * 10) + c.otherCosts,
      savings: calculateTaxSavings(c, 10)
    }));

    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-orange-100 text-orange-600 rounded-lg">
                <Calculator size={24} />
              </div>
              <div>
                <p className="text-sm text-gray-500">งบประมาณทั้งหมด (โดยประมาณ)</p>
                <h3 className="text-2xl font-bold">฿{totalBudget.toLocaleString()}</h3>
              </div>
            </div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-green-100 text-green-600 rounded-lg">
                <TrendingUp size={24} />
              </div>
              <div>
                <p className="text-sm text-gray-500">ประหยัดภาษี (200%)</p>
                <h3 className="text-2xl font-bold text-green-600">฿{totalTaxSavings.toLocaleString()}</h3>
              </div>
            </div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 text-blue-600 rounded-lg">
                <Users size={24} />
              </div>
              <div>
                <p className="text-sm text-gray-500">ผู้เข้าอบรมทั้งหมด</p>
                <h3 className="text-2xl font-bold">{courses.length * 10}</h3>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-semibold mb-4">ค่าใช้จ่ายเทียบกับการประหยัดภาษีต่อหลักสูตร</h3>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="cost" fill="#f97316" name="ค่าใช้จ่ายทั้งหมด" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="savings" fill="#22c55e" name="ประหยัดภาษี" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-semibold mb-4">ฟีเจอร์แนะนำเพิ่มเติม</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { title: "วุฒิบัตรดิจิทัล", desc: "คลังเก็บวุฒิบัตรออนไลน์สำหรับพนักงาน", icon: ShieldCheck },
                { title: "เช็คชื่อผ่าน QR", desc: "ระบบเช็คชื่อผ่าน QR Code เพื่อความแม่นยำ", icon: Users },
                { title: "ติดตามกำหนดส่ง กพร.", desc: "ระบบแจ้งเตือนวันครบกำหนดส่งเอกสาร 60 วัน", icon: AlertCircle },
                { title: "งบประมาณเทียบกับจ่ายจริง", desc: "เปรียบเทียบงบประมาณที่วางแผนไว้กับที่จ่ายจริง", icon: Calculator }
              ].map((item, i) => (
                <div key={i} className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="flex items-center gap-2 mb-1 text-orange-600">
                    <item.icon size={16} />
                    <span className="font-bold text-sm">{item.title}</span>
                  </div>
                  <p className="text-xs text-gray-500">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPlanner = () => {
    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    const monthNamesThai = [
      'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
      'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    return (
      <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold text-gray-900">แผนการอบรมประจำปี 2567</h2>
          <button className="flex items-center gap-2 bg-orange-600 text-white px-4 py-2 rounded-lg hover:bg-orange-700 transition-colors">
            <Plus size={18} />
            <span>เพิ่มหลักสูตรใหม่</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {months.map(month => {
            const monthCourses = courses.filter(c => c.month === month);
            return (
              <div key={month} className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="bg-gray-50 px-6 py-3 border-b border-gray-100 flex justify-between items-center">
                  <h3 className="font-bold text-gray-700">{monthNamesThai[month - 1]}</h3>
                  <span className="text-xs text-gray-500">{monthCourses.length} หลักสูตร</span>
                </div>
                <div className="p-4">
                  {monthCourses.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {monthCourses.map(course => (
                        <div key={course.id} className="p-4 border border-gray-200 rounded-xl hover:border-orange-300 transition-all cursor-pointer group">
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-[10px] uppercase tracking-wider font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded">
                              {course.category}
                            </span>
                            <Info size={16} className="text-gray-400 group-hover:text-orange-500" />
                          </div>
                          <h4 className="font-bold text-gray-900 mb-1">{course.name}</h4>
                          <p className="text-sm text-gray-500 line-clamp-2 mb-3">{course.description}</p>
                          <div className="flex justify-between items-center pt-3 border-t border-gray-100">
                            <div className="text-xs text-gray-500">
                              งบประมาณ: <span className="font-bold text-gray-900">฿{((course.costPerPerson * 10) + course.otherCosts).toLocaleString()}</span>
                            </div>
                            <ChevronRight size={16} className="text-gray-300 group-hover:text-orange-500 group-hover:translate-x-1 transition-all" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400 italic py-2">ไม่มีแผนการอบรมในเดือนนี้</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const handleSaveTrainees = async () => {
    if (!selectedCourseId) return;
    setIsSavingTrainees(true);
    try {
      await updateDoc(doc(db, 'courses', selectedCourseId), {
        traineeIds: selectedTraineeIds
      });
      // Success feedback could be added here
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `courses/${selectedCourseId}`);
    } finally {
      setIsSavingTrainees(false);
    }
  };

  const toggleTrainee = (id: string) => {
    setSelectedTraineeIds(prev => 
      prev.includes(id) ? prev.filter(tid => tid !== id) : [...prev, id]
    );
  };

  const toggleAllTrainees = () => {
    if (selectedTraineeIds.length === employees.length) {
      setSelectedTraineeIds([]);
    } else {
      setSelectedTraineeIds(employees.map(e => e.id));
    }
  };

  const renderTrainees = () => {
    const selectedCourse = courses.find(c => c.id === selectedCourseId);

    const filteredEmployees = employees.filter(emp => {
      const matchesSearch = 
        emp.firstName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.lastName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.employeeId.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesBranch = filterBranch === 'all' || emp.branch === filterBranch;
      const matchesPosition = filterPosition === 'all' || emp.position === filterPosition;
      const matchesSelected = !showSelectedOnly || selectedTraineeIds.includes(emp.id);

      return matchesSearch && matchesBranch && matchesPosition && matchesSelected;
    });

    const uniqueBranches = Array.from(new Set(employees.map(e => e.branch)));
    const uniquePositions = Array.from(new Set(employees.map(e => e.position)));

    return (
      <div className="space-y-6 animate-in slide-in-from-right-4 duration-500">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">การคัดเลือกผู้เข้าอบรม</h2>
            <p className="text-sm text-gray-500">เลือกพนักงานที่เหมาะสมสำหรับแต่ละหลักสูตร</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input 
                type="text" 
                placeholder="ค้นหาชื่อ หรือรหัสพนักงาน..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 w-64"
              />
            </div>
            {selectedCourseId && (
              <button 
                onClick={handleSaveTrainees}
                disabled={isSavingTrainees}
                className="bg-orange-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-orange-700 transition-all shadow-lg shadow-orange-200 flex items-center gap-2 disabled:opacity-50"
              >
                {isSavingTrainees ? <Loader2 className="animate-spin" size={18} /> : <ShieldCheck size={18} />}
                บันทึกรายชื่อ ({selectedTraineeIds.length})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 space-y-4">
            <h3 className="font-bold text-gray-700">เลือกหลักสูตร</h3>
            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
              {courses.map(course => (
                <button 
                  key={course.id}
                  onClick={() => setSelectedCourseId(course.id)}
                  className={cn(
                    "w-full text-left p-4 rounded-xl border transition-all relative overflow-hidden",
                    selectedCourseId === course.id 
                      ? "bg-orange-50 border-orange-500 shadow-sm" 
                      : "bg-white border-gray-200 hover:border-orange-300"
                  )}
                >
                  <div className="flex justify-between items-start">
                    <p className="font-bold text-gray-900 leading-tight">{course.name}</p>
                    {course.traineeIds && course.traineeIds.length > 0 && (
                      <span className="bg-orange-600 text-white text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ml-2">
                        {course.traineeIds.length}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-1">เกณฑ์: {course.criteria}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-4">
            {!selectedCourseId ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 h-64 flex flex-col items-center justify-center text-gray-400 p-8 text-center">
                <Users size={48} className="mb-4 opacity-20" />
                <p>กรุณาเลือกหลักสูตรทางด้านซ้ายเพื่อจัดการรายชื่อผู้เข้าอบรม</p>
              </div>
            ) : (
              <>
                <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-500">สาขา:</span>
                    <select 
                      value={filterBranch}
                      onChange={(e) => setFilterBranch(e.target.value)}
                      className="text-sm border border-gray-200 rounded-lg p-1.5 focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="all">ทั้งหมด</option>
                      {uniqueBranches.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-500">ตำแหน่ง:</span>
                    <select 
                      value={filterPosition}
                      onChange={(e) => setFilterPosition(e.target.value)}
                      className="text-sm border border-gray-200 rounded-lg p-1.5 focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="all">ทั้งหมด</option>
                      {uniquePositions.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer ml-auto">
                    <input 
                      type="checkbox" 
                      checked={showSelectedOnly}
                      onChange={(e) => setShowSelectedOnly(e.target.checked)}
                      className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500"
                    />
                    <span className="text-sm font-medium text-gray-600">แสดงเฉพาะที่เลือก</span>
                  </label>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                  <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                    <div>
                      <h3 className="font-bold text-gray-900">รายชื่อพนักงาน ({filteredEmployees.length})</h3>
                      <p className="text-sm text-gray-500">หลักสูตร: <span className="text-orange-600 font-bold">{selectedCourse?.name}</span></p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-sm font-medium text-gray-600">เลือกแล้ว {selectedTraineeIds.length} คน</span>
                      <button 
                        onClick={toggleAllTrainees}
                        className="text-orange-600 font-bold hover:underline text-sm"
                      >
                        {selectedTraineeIds.length === employees.length ? 'ยกเลิกทั้งหมด' : 'เลือกทั้งหมด'}
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-[500px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left">
                      <thead className="bg-gray-50 text-xs uppercase text-gray-500 font-bold sticky top-0 z-10">
                        <tr>
                          <th className="px-6 py-3 w-12 bg-gray-50">
                            <input 
                              type="checkbox" 
                              checked={selectedTraineeIds.length === employees.length && employees.length > 0}
                              onChange={toggleAllTrainees}
                              className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500 cursor-pointer" 
                            />
                          </th>
                          <th className="px-6 py-3 bg-gray-50">รหัสพนักงาน</th>
                          <th className="px-6 py-3 bg-gray-50">ชื่อ-นามสกุล</th>
                          <th className="px-6 py-3 bg-gray-50">สาขา</th>
                          <th className="px-6 py-3 bg-gray-50">ตำแหน่ง</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredEmployees.length > 0 ? (
                          filteredEmployees.map(emp => (
                            <tr 
                              key={emp.id} 
                              onClick={() => toggleTrainee(emp.id)}
                              className={cn(
                                "hover:bg-gray-50 transition-colors cursor-pointer",
                                selectedTraineeIds.includes(emp.id) ? "bg-orange-50/30" : ""
                              )}
                            >
                              <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                                <input 
                                  type="checkbox" 
                                  checked={selectedTraineeIds.includes(emp.id)}
                                  onChange={() => toggleTrainee(emp.id)}
                                  className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500 cursor-pointer" 
                                />
                              </td>
                              <td className="px-6 py-4 font-mono text-sm">{emp.employeeId}</td>
                              <td className="px-6 py-4 font-medium text-gray-900">{emp.firstName} {emp.lastName}</td>
                              <td className="px-6 py-4 text-sm text-gray-600">{emp.branch}</td>
                              <td className="px-6 py-4 text-sm text-gray-600">{emp.position}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">
                              ไม่พบข้อมูลพนักงานที่ตรงตามเงื่อนไข
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderTaxCalculator = () => {
    return (
      <div className="space-y-6 animate-in zoom-in-95 duration-500">
        <div className="bg-gradient-to-r from-orange-600 to-orange-500 p-8 rounded-2xl text-white shadow-lg">
          <h2 className="text-3xl font-bold mb-2">เครื่องคำนวณการลดหย่อนภาษี</h2>
          <p className="opacity-90">คำนวณสิทธิประโยชน์ทางภาษี 200% ตามพระราชบัญญัติส่งเสริมการพัฒนาฝีมือแรงงาน</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-6">
            <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Calculator className="text-orange-600" />
              พารามิเตอร์การคำนวณ
            </h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">เลือกหลักสูตร</label>
                <select className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-orange-500">
                  {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">จำนวนผู้เข้าอบรม</label>
                <input type="number" defaultValue={10} className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-orange-500" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">ค่าใช้จ่ายต่อคน (฿)</label>
                  <input type="number" defaultValue={2500} className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-orange-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">ค่าใช้จ่ายอื่นๆ (฿)</label>
                  <input type="number" defaultValue={5000} className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-orange-500" />
                </div>
              </div>
            </div>

            <div className="p-4 bg-blue-50 rounded-lg flex gap-3">
              <Info className="text-blue-600 shrink-0" size={20} />
              <p className="text-xs text-blue-800 leading-relaxed">
                <strong>หมายเหตุ:</strong> เพื่อให้ได้รับสิทธิลดหย่อน 200% หลักสูตรต้องได้รับการอนุมัติจากกรมพัฒนาฝีมือแรงงาน (กพร.) และค่าใช้จ่ายต้องเกิดขึ้นจริงและมีเอกสารประกอบ
              </p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-between">
            <div>
              <h3 className="text-xl font-bold text-gray-900 mb-6">ผลการคำนวณ</h3>
              <div className="space-y-4">
                <div className="flex justify-between items-center py-3 border-b border-gray-100">
                  <span className="text-gray-600">รวมค่าใช้จ่ายจริง</span>
                  <span className="font-bold text-lg">฿30,000</span>
                </div>
                <div className="flex justify-between items-center py-3 border-b border-gray-100">
                  <span className="text-gray-600">การลดหย่อนภาษี (ฐาน 100%)</span>
                  <span className="font-bold text-lg">฿30,000</span>
                </div>
                <div className="flex justify-between items-center py-3 border-b border-gray-100">
                  <span className="text-gray-600 text-orange-600 font-bold">การลดหย่อนเพิ่มเติม (โบนัส 100%)</span>
                  <span className="font-bold text-lg text-orange-600">฿30,000</span>
                </div>
                <div className="flex justify-between items-center py-3 bg-green-50 px-4 rounded-lg">
                  <span className="text-green-800 font-bold">รวมภาษีที่ประหยัดได้ (20% ของส่วนเพิ่ม ฿30k)</span>
                  <span className="font-bold text-2xl text-green-600">฿6,000</span>
                </div>
              </div>
            </div>
            
            <button className="w-full mt-6 bg-gray-900 text-white py-3 rounded-xl font-bold hover:bg-black transition-colors flex items-center justify-center gap-2">
              <FileText size={20} />
              ส่งออกสำหรับ ภ.ง.ด. 50
            </button>
          </div>
        </div>
      </div>
    );
  };

  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [courseInput, setCourseInput] = useState('');

  const analyzeCourse = async () => {
    if (!courseInput) return;
    setIsAnalyzing(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `ในฐานะผู้เชี่ยวชาญด้านพระราชบัญญัติส่งเสริมการพัฒนาฝีมือแรงงานของประเทศไทย โปรดวิเคราะห์ว่าหลักสูตรต่อไปนี้มีคุณสมบัติเหมาะสมสำหรับการลดหย่อนภาษี 200% สำหรับบริษัทบริการรถยนต์อย่าง Autobacs หรือไม่
        หลักสูตร: ${courseInput}
        สรุปสั้นๆ เป็นภาษาไทย ได้แก่:
        1. สถานะคุณสมบัติ (น่าจะผ่าน/ไม่น่าจะผ่าน)
        2. ข้อกำหนดหลักจาก กพร.
        3. ความเสี่ยงที่อาจเกิดขึ้นหรือสิ่งที่ควรระวัง`,
      });
      setAiAnalysis(response.text || "ไม่สามารถวิเคราะห์ได้ในขณะนี้");
    } catch (error) {
      console.error(error);
      setAiAnalysis("เกิดข้อผิดพลาดในการเชื่อมต่อกับบริการ AI");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const renderDSD = () => {
    return (
      <div className="space-y-6 animate-in fade-in duration-700">
        <div className="flex items-center gap-4 mb-8">
          <div className="p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-200">
            <ShieldCheck size={32} />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900">ผู้ช่วยด้านการยื่นรับรอง กพร.</h2>
            <p className="text-gray-500">อ้างอิงเกณฑ์จากกรมพัฒนาฝีมือแรงงานแบบเรียลไทม์</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                <AlertCircle className="text-orange-500" size={20} />
                เกณฑ์สำคัญในการพิจารณาลดหย่อนภาษี
              </h3>
              <ul className="space-y-3">
                {[
                  "หลักสูตรต้องเกี่ยวข้องกับการดำเนินธุรกิจของบริษัท",
                  "การฝึกอบรมต้องดำเนินการโดยวิทยากรหรือสถาบันที่ได้รับการรับรอง",
                  "ผู้เข้าอบรมต้องมีเวลาเรียนไม่น้อยกว่า 80% ของระยะเวลาอบรม",
                  "ต้องยื่นรับรองต่อ กพร. ภายใน 60 วันหลังจากเสร็จสิ้นการอบรม",
                  "เอกสารการชำระเงินทั้งหมดต้องเป็นชื่อบริษัทและระบุเลขประจำตัวผู้เสียภาษีที่ถูกต้อง"
                ].map((item, i) => (
                  <li key={i} className="flex gap-3 text-sm text-gray-700">
                    <div className="w-5 h-5 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 text-[10px] font-bold">
                      {i + 1}
                    </div>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                <CalendarRange className="text-blue-600" size={20} />
                ติดตามกำหนดส่งเอกสาร กพร.
              </h3>
              <div className="space-y-4">
                {courses.filter(c => c.status === 'เสร็จสิ้น' && c.completionDate).map(course => {
                  const completionDate = parseISO(course.completionDate!);
                  const deadlineDate = addDays(completionDate, 60);
                  const daysRemaining = differenceInDays(deadlineDate, new Date());
                  const progress = Math.max(0, Math.min(100, (daysRemaining / 60) * 100));
                  
                  return (
                    <div key={course.id} className="p-4 border border-gray-100 rounded-xl bg-gray-50/50">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <h4 className="font-bold text-gray-900 text-sm">{course.name}</h4>
                          <p className="text-xs text-gray-500">เสร็จสิ้นเมื่อ: {format(completionDate, 'dd MMM yyyy', { locale: th })}</p>
                        </div>
                        <div className={cn(
                          "px-2 py-1 rounded text-[10px] font-bold uppercase",
                          daysRemaining < 15 ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700"
                        )}>
                          เหลืออีก {daysRemaining} วัน
                        </div>
                      </div>
                      
                      <div className="w-full bg-gray-200 rounded-full h-1.5 mb-2">
                        <div 
                          className={cn(
                            "h-1.5 rounded-full transition-all duration-500",
                            daysRemaining < 15 ? "bg-red-500" : "bg-blue-500"
                          )} 
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      
                      <div className="flex justify-between items-center text-[10px]">
                        <span className="text-gray-500">กำหนดส่ง: {format(deadlineDate, 'dd MMM yyyy', { locale: th })}</span>
                        <button 
                          onClick={() => setSubmittingCourse(course)}
                          className="text-blue-600 font-bold hover:underline"
                        >
                          ยื่นตอนนี้
                        </button>
                      </div>
                    </div>
                  );
                })}
                {courses.filter(c => c.status === 'เสร็จสิ้น').length === 0 && (
                  <div className="text-center py-8 text-gray-400">
                    <Info size={32} className="mx-auto mb-2 opacity-20" />
                    <p className="text-sm">ไม่มีหลักสูตรที่เสร็จสิ้นและรอยื่นข้อมูล</p>
                  </div>
                )}
              </div>
            </div>

            {/* Submitted History */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
                <ShieldCheck className="text-green-600" size={20} />
                ประวัติการยื่นรับรอง
              </h3>
              <div className="space-y-3">
                {courses.filter(c => c.status === 'ยื่นกรมแล้ว').map(course => (
                  <div key={course.id} className="flex items-center justify-between p-3 border border-gray-100 rounded-lg bg-green-50/30">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-green-100 text-green-600 rounded">
                        <FileText size={16} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900">{course.name}</p>
                        <p className="text-[10px] text-gray-500">สถานะ: ยื่นต่อ กพร. สำเร็จแล้ว</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => {
                        setSubmittingCourse(course);
                        setShowST1Preview(true);
                      }}
                      className="text-xs font-bold text-green-700 hover:underline"
                    >
                      ดู สท. 1
                    </button>
                  </div>
                ))}
                {courses.filter(c => c.status === 'ยื่นกรมแล้ว').length === 0 && (
                  <p className="text-sm text-gray-400 text-center py-4 italic">ยังไม่มีการยื่นข้อมูล</p>
                )}
              </div>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="font-bold text-gray-900 mb-4">ผู้ช่วย AI: ตรวจสอบหลักสูตร (กพร.)</h3>
              <div className="flex gap-2">
                <input 
                  type="text" 
                  value={courseInput}
                  onChange={(e) => setCourseInput(e.target.value)}
                  placeholder="สอบถามเกณฑ์ กพร. สำหรับหลักสูตรที่ต้องการ..." 
                  className="flex-1 p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-orange-500"
                />
                <button 
                  onClick={analyzeCourse}
                  disabled={isAnalyzing}
                  className="bg-orange-600 text-white px-6 py-2 rounded-xl font-bold hover:bg-orange-700 transition-colors disabled:opacity-50"
                >
                  {isAnalyzing ? "กำลังวิเคราะห์..." : "วิเคราะห์"}
                </button>
              </div>
              {aiAnalysis ? (
                <div className="mt-4 p-4 bg-orange-50 rounded-xl border border-orange-200 text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">
                  <div className="flex items-center gap-2 mb-2 text-orange-700 font-bold">
                    <BookOpen size={16} />
                    ผลการวิเคราะห์โดย AI:
                  </div>
                  {aiAnalysis}
                </div>
              ) : (
                <div className="mt-4 p-4 bg-gray-50 rounded-xl border border-dashed border-gray-300 text-center text-gray-500 text-sm">
                  กรอกชื่อหลักสูตรเพื่อตรวจสอบความเป็นไปได้ในการลดหย่อนภาษี 200%
                </div>
              )}
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="font-bold text-gray-900 mb-4">ลิงก์ด่วน</h3>
              <div className="space-y-2">
                {[
                  "เว็บไซต์ทางการ กพร.",
                  "เข้าสู่ระบบ E-Service",
                  "ดาวน์โหลดแบบฟอร์ม สท. 1",
                  "คู่มือการลดหย่อนภาษี 2567",
                  "ศูนย์ฝึกอบรมที่ได้รับการรับรอง"
                ].map((link, i) => (
                  <a key={i} href="#" className="flex items-center justify-between p-3 hover:bg-gray-50 rounded-lg text-sm text-gray-700 group">
                    {link}
                    <ChevronRight size={14} className="text-gray-400 group-hover:text-orange-500" />
                  </a>
                ))}
              </div>
            </div>

            <div className="bg-orange-900 p-6 rounded-xl text-white">
              <h4 className="font-bold mb-2">ต้องการความช่วยเหลือ?</h4>
              <p className="text-xs opacity-80 mb-4">ทีมงานฝ่ายบุคคลของเราพร้อมให้คำปรึกษาเกี่ยวกับโครงสร้างการอบรมที่ซับซ้อน</p>
              <button className="w-full py-2 bg-white text-orange-900 rounded-lg font-bold text-sm">ติดต่อฝ่ายสนับสนุน</button>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
              <h3 className="font-bold text-gray-900 mb-4">ฟีเจอร์แนะนำเพิ่มเติม</h3>
              <div className="space-y-3">
                {[
                  { title: "งบประมาณเทียบกับจ่ายจริง", desc: "เปรียบเทียบงบประมาณที่วางแผนไว้กับที่จ่ายจริง", icon: Calculator },
                  { title: "วุฒิบัตรดิจิทัล", desc: "คลังเก็บวุฒิบัตรออนไลน์สำหรับพนักงาน", icon: ShieldCheck },
                  { title: "เช็คชื่อผ่าน QR", desc: "ระบบเช็คชื่อผ่าน QR Code เพื่อความแม่นยำ", icon: Users }
                ].map((item, i) => (
                  <div key={i} className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                    <div className="flex items-center gap-2 mb-1 text-orange-600">
                      <item.icon size={16} />
                      <span className="font-bold text-sm">{item.title}</span>
                    </div>
                    <p className="text-xs text-gray-500">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 flex text-gray-900 font-sans">
      {/* Sidebar */}
      <aside className={cn(
        "bg-gray-900 text-white transition-all duration-300 flex flex-col shrink-0",
        isSidebarOpen ? "w-64" : "w-20"
      )}>
        <div className="p-6 flex items-center gap-3">
          <div className="w-8 h-8 bg-orange-600 rounded-lg flex items-center justify-center font-bold text-xl shrink-0">A</div>
          {isSidebarOpen && <span className="font-bold text-xl tracking-tight">AUTOBACS</span>}
        </div>

        <nav className="flex-1 px-4 py-6 space-y-2">
          {[
            { id: 'dashboard', icon: LayoutDashboard, label: 'แดชบอร์ด' },
            { id: 'planner', icon: CalendarRange, label: 'แผนการอบรม' },
            { id: 'trainees', icon: Users, label: 'ผู้เข้าอบรม' },
            { id: 'tax', icon: Calculator, label: 'คำนวณภาษี' },
            { id: 'dsd', icon: ShieldCheck, label: 'ความสอดคล้อง กพร.' },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as any)}
              className={cn(
                "w-full flex items-center gap-4 p-3 rounded-xl transition-all group",
                activeTab === item.id 
                  ? "bg-orange-600 text-white shadow-lg shadow-orange-900/20" 
                  : "text-gray-400 hover:bg-gray-800 hover:text-white"
              )}
            >
              <item.icon size={20} className={cn(activeTab === item.id ? "text-white" : "group-hover:text-white")} />
              {isSidebarOpen && <span className="font-medium">{item.label}</span>}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-gray-800">
          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="w-full flex items-center gap-4 p-3 text-gray-400 hover:text-white transition-colors"
          >
            {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            {isSidebarOpen && <span className="text-sm font-medium">ย่อเมนู</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-8 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">ระบบบริหารจัดการการอบรม</span>
            <ChevronRight size={14} className="text-gray-300" />
            <span className="text-sm font-bold text-gray-900 capitalize">
              {activeTab === 'dashboard' ? 'แดชบอร์ด' : 
               activeTab === 'planner' ? 'แผนการอบรม' : 
               activeTab === 'trainees' ? 'ผู้เข้าอบรม' : 
               activeTab === 'tax' ? 'คำนวณภาษี' : 'ความสอดคล้อง กพร.'}
            </span>
          </div>
          <div className="flex items-center gap-4">
            {user ? (
              <>
                <div className="text-right hidden sm:block">
                  <p className="text-sm font-bold text-gray-900">{user.displayName || 'ผู้ใช้งาน'}</p>
                  <p className="text-xs text-gray-500">{user.email}</p>
                </div>
                <div className="relative group">
                  <img 
                    src={user.photoURL || `https://ui-avatars.com/api/?name=${user.displayName || 'U'}`} 
                    alt="profile" 
                    className="w-10 h-10 rounded-full border-2 border-white shadow-sm cursor-pointer"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-gray-100 hidden group-hover:block z-50">
                    <button 
                      onClick={logout}
                      className="w-full flex items-center gap-2 p-3 text-red-600 hover:bg-red-50 rounded-xl transition-colors text-sm font-bold"
                    >
                      <LogOut size={16} />
                      ออกจากระบบ
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <button 
                onClick={loginWithGoogle}
                className="bg-orange-600 text-white px-4 py-2 rounded-lg font-bold text-sm hover:bg-orange-700 transition-colors"
              >
                เข้าสู่ระบบ
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
          {!isAuthReady || (user && isLoading) ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
              <Loader2 className="animate-spin mb-4" size={48} />
              <p className="font-medium">กำลังโหลดข้อมูล...</p>
            </div>
          ) : !user ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
              <div className="w-20 h-20 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mb-6">
                <ShieldCheck size={48} />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">ยินดีต้อนรับสู่ระบบ Autobacs Training</h2>
              <p className="text-gray-500 mb-8">กรุณาเข้าสู่ระบบเพื่อจัดการแผนการอบรมและยื่นรับรอง กพร. สำหรับบริษัทของคุณ</p>
              <button 
                onClick={loginWithGoogle}
                className="w-full bg-orange-600 text-white py-4 rounded-2xl font-bold text-lg hover:bg-orange-700 transition-all shadow-lg shadow-orange-200 flex items-center justify-center gap-3"
              >
                <img src="https://www.google.com/favicon.ico" className="w-6 h-6" alt="google" />
                เข้าสู่ระบบด้วย Google
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && renderDashboard()}
              {activeTab === 'planner' && renderPlanner()}
              {activeTab === 'trainees' && renderTrainees()}
              {activeTab === 'tax' && renderTaxCalculator()}
              {activeTab === 'dsd' && renderDSD()}
            </>
          )}
        </div>
      </main>

      {/* Submission Workflow Modal */}
      {submittingCourse && !showST1Preview && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-xl font-bold text-gray-900">ขั้นตอนการยื่นรับรอง กพร.</h3>
              <button onClick={() => setSubmittingCourse(null)} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>
            
            <div className="p-8 space-y-6">
              <div className="flex items-center gap-4 p-4 bg-blue-50 rounded-xl border border-blue-100">
                <div className="p-3 bg-blue-600 text-white rounded-lg">
                  <BookOpen size={24} />
                </div>
                <div>
                  <h4 className="font-bold text-gray-900">{submittingCourse.name}</h4>
                  <p className="text-sm text-gray-500">ตรวจสอบรายละเอียดก่อนยื่นต่อกรมพัฒนาฝีมือแรงงาน</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h5 className="font-bold text-gray-700 text-sm uppercase tracking-wider">รายการตรวจสอบ</h5>
                  <div className="space-y-2">
                    {[
                      "บัญชีรายชื่อผู้เข้าอบรม (เข้าเรียน 80%+)",
                      "รายละเอียดหลักสูตรและกำหนดการ",
                      "คุณสมบัติวิทยากร",
                      "ใบเสร็จรับเงินและใบแจ้งหนี้",
                      "รูปถ่ายระหว่างการอบรม"
                    ].map((item, i) => (
                      <label key={i} className="flex items-center gap-3 cursor-pointer group">
                        <input type="checkbox" className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500" />
                        <span className="text-sm text-gray-600 group-hover:text-gray-900">{item}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="space-y-4">
                  <h5 className="font-bold text-gray-700 text-sm uppercase tracking-wider">สรุปผู้เข้าอบรม</h5>
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-gray-500">จำนวนทั้งหมด:</span>
                      <span className="font-bold">10 คน</span>
                    </div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-gray-500">การเข้าเรียนเฉลี่ย:</span>
                      <span className="font-bold text-green-600">92%</span>
                    </div>
                    <button className="w-full mt-2 text-xs font-bold text-orange-600 hover:underline">ดูรายชื่อทั้งหมด</button>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button 
                  onClick={() => setShowST1Preview(true)}
                  className="flex-1 flex items-center justify-center gap-2 bg-gray-100 text-gray-900 py-3 rounded-xl font-bold hover:bg-gray-200 transition-colors"
                >
                  <FileText size={20} />
                  สร้าง สท. 1
                </button>
                <button 
                  onClick={() => handleDSDSubmit(submittingCourse.id)}
                  className="flex-1 flex items-center justify-center gap-2 bg-orange-600 text-white py-3 rounded-xl font-bold hover:bg-orange-700 transition-colors shadow-lg shadow-orange-200"
                >
                  <ShieldCheck size={20} />
                  ยืนยันการยื่น
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* S.T. 1 Preview Modal */}
      {showST1Preview && submittingCourse && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] p-4 overflow-y-auto">
          <div className="my-8">
            {renderST1Form(submittingCourse)}
          </div>
        </div>
      )}

      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .bg-white { border: none !important; box-shadow: none !important; }
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #e5e7eb;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #d1d5db;
        }
      `}</style>
    </div>
  );
}
