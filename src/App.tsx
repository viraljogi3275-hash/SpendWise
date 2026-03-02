import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Minus, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  Calendar, 
  Tag, 
  Trash2, 
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  X,
  PieChart as PieChartIcon,
  LayoutDashboard,
  Camera,
  Search,
  Filter,
  RefreshCw,
  Settings,
  Share2,
  PlusCircle,
  Pencil
} from 'lucide-react';
import { format, parseISO, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import { 
  PieChart, 
  Pie, 
  Cell, 
  ResponsiveContainer, 
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend
} from 'recharts';
import { Transaction, TransactionType, Category, CURRENCIES, FREQUENCIES } from './types';
import { cn } from './lib/utils';

export default function App() {
  const [userEmail, setUserEmail] = useState<string | null>(localStorage.getItem('spendwise_email'));
  const [loginEmail, setLoginEmail] = useState('');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'transactions' | 'reports' | 'settings'>('dashboard');

  // Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterType, setFilterType] = useState('');

  // Form State
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [currency, setCurrency] = useState('USD');
  const [isRecurring, setIsRecurring] = useState(false);
  const [frequency, setFrequency] = useState('monthly');

  // Category Form State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryType, setNewCategoryType] = useState<TransactionType>('expense');

  // Share State
  const [shareEmail, setShareEmail] = useState('');
  const [shareStatus, setShareStatus] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [showRestorePrompt, setShowRestorePrompt] = useState(false);
  const [backupData, setBackupData] = useState<Transaction[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (userEmail) {
      fetchTransactions();
      fetchCategories();
    } else {
      setLoading(false);
    }
  }, [userEmail, searchQuery, filterCategory, filterType]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = loginEmail.trim().toLowerCase();
    if (normalizedEmail && normalizedEmail.includes('@')) {
      localStorage.setItem('spendwise_email', normalizedEmail);
      setUserEmail(normalizedEmail);
      setLoading(true);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('spendwise_email');
    setUserEmail(null);
    setTransactions([]);
    setCategories([]);
  };

  const fetchTransactions = async () => {
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append('search', searchQuery);
      if (filterCategory) params.append('category', filterCategory);
      if (filterType) params.append('type', filterType);
      
      const res = await fetch(`/api/transactions?${params.toString()}`, {
        headers: { 'x-user-email': userEmail! }
      });
      const data = await res.json();
      setTransactions(data);
      
      // Update local backup if we have data
      if (data.length > 0 && !searchQuery && !filterCategory && !filterType) {
        localStorage.setItem(`spendwise_backup_${userEmail}`, JSON.stringify(data));
      } else if (data.length === 0 && !searchQuery && !filterCategory && !filterType) {
        // If server is empty but we have a local backup, show restore prompt
        const localBackup = localStorage.getItem(`spendwise_backup_${userEmail}`);
        if (localBackup) {
          const parsedBackup = JSON.parse(localBackup);
          if (parsedBackup.length > 0) {
            setBackupData(parsedBackup);
            setShowRestorePrompt(true);
          }
        }
      }
    } catch (error) {
      console.error('Failed to fetch:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories', {
        headers: { 'x-user-email': userEmail! }
      });
      const data = await res.json();
      setCategories(data);
      if (data.length > 0 && !category) {
        setCategory(data.find((c: Category) => c.type === type)?.name || data[0].name);
      }
    } catch (error) {
      console.error('Failed to fetch categories:', error);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName) return;
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-user-email': userEmail!
        },
        body: JSON.stringify({ name: newCategoryName, type: newCategoryType })
      });
      if (res.ok) {
        fetchCategories();
        setIsCategoryModalOpen(false);
        setNewCategoryName('');
      }
    } catch (error) {
      console.error('Failed to add category:', error);
    }
  };

  const handleScanReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanning(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      setReceiptImage(base64);
      try {
        const res = await fetch('/api/scan-receipt', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'x-user-email': userEmail!
          },
          body: JSON.stringify({ image: base64 })
        });
        const data = await res.json();
        if (data.amount) setAmount(data.amount.toString());
        if (data.date) setDate(data.date);
        if (data.category) {
          const cat = categories.find(c => c.name.toLowerCase() === data.category.toLowerCase());
          if (cat) setCategory(cat.name);
        }
      } catch (error) {
        console.error('Scan failed:', error);
      } finally {
        setScanning(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || isNaN(Number(amount)) || isSubmitting) return;

    setIsSubmitting(true);
    const transactionData = {
      type,
      amount: Number(amount),
      category,
      description,
      date,
      currency,
      is_recurring: isRecurring ? 1 : 0,
      frequency: isRecurring ? frequency : null,
      receipt_image: receiptImage
    };

    try {
      const url = editingTransaction 
        ? `/api/transactions/${editingTransaction.id}` 
        : '/api/transactions';
      const method = editingTransaction ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'x-user-email': userEmail!
        },
        body: JSON.stringify(transactionData)
      });
      if (res.ok) {
        fetchTransactions();
        setIsModalOpen(false);
        resetForm();
      }
    } catch (error) {
      console.error('Failed to save:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this transaction?')) return;
    try {
      const res = await fetch('/api/transactions/' + id, { 
        method: 'DELETE',
        headers: { 'x-user-email': userEmail! }
      });
      if (res.ok) {
        setTransactions(prev => prev.filter(t => t.id !== id));
      }
    } catch (error) {
      console.error('Failed to delete:', error);
    }
  };

  const handleEdit = (t: Transaction) => {
    setEditingTransaction(t);
    setType(t.type);
    setAmount(t.amount.toString());
    setCategory(t.category);
    setDescription(t.description || '');
    setDate(t.date);
    setCurrency(t.currency || 'USD');
    setIsRecurring(!!t.is_recurring);
    setFrequency(t.frequency || 'monthly');
    setReceiptImage(t.receipt_image || null);
    setIsModalOpen(true);
  };

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareEmail || !shareEmail.includes('@')) return;
    
    try {
      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-user-email': userEmail!
        },
        body: JSON.stringify({ email: shareEmail })
      });
      const data = await res.json();
      if (res.ok) {
        setShareStatus({ type: 'success', message: data.message });
        setShareEmail('');
      } else {
        setShareStatus({ type: 'error', message: data.error });
      }
    } catch (error) {
      setShareStatus({ type: 'error', message: 'Failed to share access' });
    }
    
    setTimeout(() => setShareStatus(null), 3000);
  };

  const handleRestore = async () => {
    setLoading(true);
    try {
      for (const t of backupData) {
        await fetch('/api/transactions', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'x-user-email': userEmail!
          },
          body: JSON.stringify({
            ...t,
            id: undefined, // Let server generate new ID
            created_at: undefined
          })
        });
      }
      setShowRestorePrompt(false);
      fetchTransactions();
    } catch (error) {
      console.error('Restore failed:', error);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setEditingTransaction(null);
    setType('expense');
    setAmount('');
    setCategory(categories.find(c => c.type === 'expense')?.name || '');
    setDescription('');
    setDate(format(new Date(), 'yyyy-MM-dd'));
    setCurrency('USD');
    setIsRecurring(false);
    setReceiptImage(null);
  };

  const stats = useMemo(() => {
    const income = transactions
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);
    const expenses = transactions
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);
    return { income, expenses, balance: income - expenses };
  }, [transactions]);

  const chartData = useMemo(() => {
    const expenseByCategory: Record<string, number> = {};
    transactions
      .filter(t => t.type === 'expense')
      .forEach(t => {
        expenseByCategory[t.category] = (expenseByCategory[t.category] || 0) + t.amount;
      });
    return Object.entries(expenseByCategory).map(([name, value]) => ({ name, value }));
  }, [transactions]);

  const monthlyHistory = useMemo(() => {
    const months: Record<string, { month: string, income: number, expense: number }> = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = format(d, 'MMM yyyy');
      months[key] = { month: key, income: 0, expense: 0 };
    }
    transactions.forEach(t => {
      const key = format(parseISO(t.date), 'MMM yyyy');
      if (months[key]) {
        if (t.type === 'income') months[key].income += t.amount;
        else months[key].expense += t.amount;
      }
    });
    return Object.values(months);
  }, [transactions]);

  const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4'];

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-zinc-200 border-t-zinc-900" />
      </div>
    );
  }

  if (!userEmail) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md rounded-[40px] bg-white p-10 shadow-2xl border border-zinc-100"
        >
          <div className="flex justify-center mb-8">
            <div className="h-20 w-20 bg-zinc-900 rounded-[24px] flex items-center justify-center text-white shadow-xl rotate-6">
              <Wallet size={40} />
            </div>
          </div>
          <h1 className="text-3xl font-bold text-center mb-2">SpendWise</h1>
          <p className="text-zinc-500 text-center mb-10">Manage your wealth, together or alone.</p>
          
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 ml-1">Email Address</label>
              <input 
                type="email" 
                required
                placeholder="you@example.com"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full rounded-2xl bg-zinc-50 p-5 text-sm font-medium outline-none border border-transparent focus:border-zinc-200 transition-all"
              />
            </div>
            <button 
              type="submit"
              className="w-full rounded-2xl bg-zinc-900 py-5 text-lg font-bold text-white shadow-xl transition-transform active:scale-[0.98]"
            >
              Get Started
            </button>
          </form>
          <p className="mt-8 text-center text-[10px] text-zinc-400 uppercase tracking-widest">
            Enter any email to start tracking
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 pb-24">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto max-w-lg flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight">SpendWise</h1>
            <p className="text-xs text-zinc-500 truncate max-w-[150px]">{userEmail}</p>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setIsModalOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-900 text-white shadow-lg transition-transform active:scale-95"
            >
              <Plus size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-6 pt-6">
        {showRestorePrompt && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 rounded-3xl bg-amber-50 p-6 border border-amber-100 shadow-sm"
          >
            <div className="flex items-start gap-4">
              <div className="h-10 w-10 flex items-center justify-center rounded-full bg-amber-100 text-amber-600 shrink-0">
                <RefreshCw size={20} />
              </div>
              <div className="flex-1">
                <h4 className="font-bold text-amber-900">Data Recovery Available</h4>
                <p className="text-xs text-amber-700 mt-1">
                  We found {backupData.length} records in your local backup that aren't on the server. This can happen if the cloud database was reset.
                </p>
                <div className="mt-4 flex gap-2">
                  <button 
                    onClick={handleRestore}
                    className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm active:scale-95 transition-transform"
                  >
                    Restore to Cloud
                  </button>
                  <button 
                    onClick={() => setShowRestorePrompt(false)}
                    className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-amber-700 border border-amber-200 active:scale-95 transition-transform"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'dashboard' ? (
          <div className="space-y-6">
            {/* Welcome Message */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold">Welcome back!</h2>
                <p className="text-xs text-zinc-500">Here's your financial overview.</p>
              </div>
              {loading && <RefreshCw size={16} className="animate-spin text-zinc-400" />}
            </div>

            {/* Balance Card */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-3xl bg-zinc-900 p-8 text-white shadow-xl"
            >
              <p className="text-sm font-medium opacity-60">Total Balance</p>
              <h2 className="mt-1 text-4xl font-bold tracking-tight">
                ${stats.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </h2>
              <div className="mt-8 grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                    <TrendingUp size={16} />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider opacity-60">Income</p>
                    <p className="font-semibold text-emerald-400">+${stats.income.toLocaleString()}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-4">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
                    <TrendingDown size={16} />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider opacity-60">Expenses</p>
                    <p className="font-semibold text-rose-400">-${stats.expenses.toLocaleString()}</p>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Chart Section */}
            {chartData.length > 0 && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="rounded-3xl bg-white p-6 shadow-sm border border-zinc-100"
              >
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-zinc-900">Expense Breakdown</h3>
                  <PieChartIcon size={18} className="text-zinc-400" />
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {chartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <RechartsTooltip 
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </motion.div>
            )}

            {/* Recent Transactions */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-900">Recent Activity</h3>
                <button 
                  onClick={() => setActiveTab('transactions')}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
                >
                  View All
                </button>
              </div>
              <div className="space-y-3">
                {transactions.slice(0, 5).map((t: Transaction) => (
                  <TransactionItem key={t.id} transaction={t} onDelete={handleDelete} onEdit={handleEdit} />
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === 'transactions' ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
                <input 
                  type="text" 
                  placeholder="Search transactions..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-2xl bg-white border border-zinc-100 py-3 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-zinc-900/5"
                />
              </div>
              <select 
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="rounded-2xl bg-white border border-zinc-100 p-3 text-sm outline-none"
              >
                <option value="">All Types</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
            </div>

            <div className="space-y-3">
              {transactions.map((t: Transaction) => (
                <TransactionItem key={t.id} transaction={t} onDelete={handleDelete} onEdit={handleEdit} />
              ))}
            </div>
          </div>
        ) : activeTab === 'reports' ? (
          <div className="space-y-6">
            <h3 className="font-semibold text-zinc-900">Financial Reports</h3>
            <div className="h-72 w-full rounded-3xl bg-white p-6 shadow-sm border border-zinc-100">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyHistory}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#a1a1aa' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#a1a1aa' }} />
                  <RechartsTooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                  <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px', fontSize: '12px' }} />
                  <Bar dataKey="income" fill="#10b981" radius={[4, 4, 0, 0]} name="Income" />
                  <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} name="Expense" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <h3 className="font-semibold text-zinc-900">Settings</h3>
            <div className="rounded-3xl bg-white p-6 shadow-sm border border-zinc-100 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-semibold">Custom Categories</h4>
                  <p className="text-xs text-zinc-500">Add your own income or expense categories</p>
                </div>
                <button 
                  onClick={() => setIsCategoryModalOpen(true)}
                  className="p-2 text-zinc-900 hover:bg-zinc-50 rounded-full transition-colors"
                >
                  <PlusCircle size={24} />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {categories.map(c => (
                  <span key={c.id} className={cn(
                    "px-3 py-1 rounded-full text-xs font-medium",
                    c.type === 'income' ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                  )}>
                    {c.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-3xl bg-white p-6 shadow-sm border border-zinc-100">
              <h4 className="font-semibold mb-4 flex items-center gap-2">
                <RefreshCw size={18} className="text-zinc-400" />
                Data Persistence
              </h4>
              <p className="text-xs text-zinc-500 mb-4">
                Your data is saved to our cloud database. As a safety measure, we also keep a local backup in your browser.
              </p>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 border border-zinc-100">
                  <span className="text-xs font-medium">Local Backup</span>
                  <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">Active</span>
                </div>
                <button 
                  onClick={() => {
                    const localBackup = localStorage.getItem(`spendwise_backup_${userEmail}`);
                    if (localBackup) {
                      const parsed = JSON.parse(localBackup);
                      setBackupData(parsed);
                      setShowRestorePrompt(true);
                    } else {
                      alert('No local backup found.');
                    }
                  }}
                  className="w-full rounded-xl bg-zinc-100 py-3 text-xs font-bold text-zinc-900 active:scale-95 transition-transform"
                >
                  Check for Backups
                </button>
                <button 
                  onClick={() => {
                    const localBackup = localStorage.getItem(`spendwise_backup_${userEmail}`);
                    if (localBackup) {
                      const blob = new Blob([localBackup], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `spendwise_backup_${format(new Date(), 'yyyy-MM-dd')}.json`;
                      a.click();
                    } else {
                      alert('No data to export.');
                    }
                  }}
                  className="w-full rounded-xl bg-zinc-100 py-3 text-xs font-bold text-zinc-900 active:scale-95 transition-transform"
                >
                  Export Data (JSON)
                </button>
              </div>
            </div>

            <div className="rounded-3xl bg-white p-6 shadow-sm border border-zinc-100">
              <h4 className="font-semibold mb-4 flex items-center gap-2">
                <Share2 size={18} className="text-zinc-400" />
                Share Access
              </h4>
              <p className="text-xs text-zinc-500 mb-4">Invite someone to view and manage your transactions.</p>
              <form onSubmit={handleShare} className="space-y-3">
                <input 
                  type="email"
                  placeholder="partner@example.com"
                  value={shareEmail}
                  onChange={(e) => setShareEmail(e.target.value)}
                  className="w-full rounded-xl bg-zinc-50 p-3 text-sm outline-none border border-transparent focus:border-zinc-200"
                />
                <button 
                  type="submit"
                  className="w-full rounded-xl bg-zinc-900 py-3 text-sm font-bold text-white shadow-md active:scale-95 transition-transform"
                >
                  Share Access
                </button>
              </form>
              {shareStatus && (
                <p className={cn(
                  "mt-3 text-center text-[10px] font-bold uppercase tracking-widest",
                  shareStatus.type === 'success' ? "text-emerald-500" : "text-rose-500"
                )}>
                  {shareStatus.message}
                </p>
              )}
            </div>

            <div className="rounded-3xl bg-white p-6 shadow-sm border border-zinc-100">
              <h4 className="font-semibold mb-4">Account</h4>
              <div className="mb-4 p-4 rounded-2xl bg-zinc-50 border border-zinc-100">
                <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Logged in as</p>
                <p className="text-sm font-medium text-zinc-900 truncate">{userEmail}</p>
              </div>
              <button 
                onClick={handleLogout}
                className="w-full rounded-2xl bg-rose-50 py-4 text-sm font-bold text-rose-600 hover:bg-rose-100 transition-colors"
              >
                Log Out
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 border-t border-zinc-100 bg-white/80 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-around">
          <button onClick={() => setActiveTab('dashboard')} className={cn("flex flex-col items-center gap-1", activeTab === 'dashboard' ? "text-zinc-900" : "text-zinc-400")}>
            <LayoutDashboard size={20} />
            <span className="text-[10px] font-medium uppercase">Home</span>
          </button>
          <button onClick={() => setActiveTab('reports')} className={cn("flex flex-col items-center gap-1", activeTab === 'reports' ? "text-zinc-900" : "text-zinc-400")}>
            <PieChartIcon size={20} />
            <span className="text-[10px] font-medium uppercase">Reports</span>
          </button>
          <button onClick={() => setActiveTab('transactions')} className={cn("flex flex-col items-center gap-1", activeTab === 'transactions' ? "text-zinc-900" : "text-zinc-400")}>
            <Calendar size={20} />
            <span className="text-[10px] font-medium uppercase">History</span>
          </button>
          <button onClick={() => setActiveTab('settings')} className={cn("flex flex-col items-center gap-1", activeTab === 'settings' ? "text-zinc-900" : "text-zinc-400")}>
            <Settings size={20} />
            <span className="text-[10px] font-medium uppercase">Settings</span>
          </button>
        </div>
      </nav>

      {/* Add Transaction Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsModalOpen(false)} className="fixed inset-0 z-40 bg-zinc-900/40 backdrop-blur-sm" />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} className="fixed bottom-0 left-0 right-0 z-50 rounded-t-[32px] bg-white p-8 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="mx-auto max-max-w-lg">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-2xl font-bold">{editingTransaction ? 'Edit Transaction' : 'Add Transaction'}</h2>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 hover:bg-zinc-200 transition-colors"
                      disabled={scanning}
                    >
                      {scanning ? <RefreshCw size={20} className="animate-spin" /> : <Camera size={20} />}
                    </button>
                    <button onClick={() => setIsModalOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 hover:bg-zinc-200"><X size={20} /></button>
                  </div>
                </div>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleScanReceipt} />

                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="flex gap-2 rounded-2xl bg-zinc-100 p-1">
                    <button type="button" onClick={() => setType('expense')} className={cn("flex-1 rounded-xl py-3 text-sm font-semibold", type === 'expense' ? "bg-white shadow-sm" : "text-zinc-500")}>Expense</button>
                    <button type="button" onClick={() => setType('income')} className={cn("flex-1 rounded-xl py-3 text-sm font-semibold", type === 'income' ? "bg-white shadow-sm" : "text-zinc-500")}>Income</button>
                  </div>

                  <div className="relative">
                    <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="absolute left-4 top-1/2 -translate-y-1/2 bg-transparent font-bold text-zinc-400 outline-none">
                      {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <input type="number" step="0.01" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-3xl bg-zinc-50 py-8 pl-20 pr-6 text-5xl font-bold outline-none" />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Category</label>
                      <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-2xl bg-zinc-50 p-4 text-sm font-medium outline-none appearance-none">
                        {categories.filter(c => c.type === type).map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Date</label>
                      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-2xl bg-zinc-50 p-4 text-sm font-medium outline-none" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-4 rounded-2xl bg-zinc-50">
                    <div className="flex items-center gap-2">
                      <RefreshCw size={18} className="text-zinc-400" />
                      <span className="text-sm font-medium">Recurring Transaction</span>
                    </div>
                    <button type="button" onClick={() => setIsRecurring(!isRecurring)} className={cn("w-12 h-6 rounded-full transition-colors relative", isRecurring ? "bg-zinc-900" : "bg-zinc-200")}>
                      <div className={cn("absolute top-1 w-4 h-4 rounded-full bg-white transition-all", isRecurring ? "left-7" : "left-1")} />
                    </button>
                  </div>

                  {isRecurring && (
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Frequency</label>
                      <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="w-full rounded-2xl bg-zinc-50 p-4 text-sm font-medium outline-none">
                        {FREQUENCIES.map(f => <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>)}
                      </select>
                    </div>
                  )}

                  <input type="text" placeholder="Description (Optional)" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-2xl bg-zinc-50 p-4 text-sm font-medium outline-none" />
                  
                  {receiptImage && (
                    <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-zinc-100">
                      <img src={receiptImage} alt="Receipt preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      <button 
                        type="button" 
                        onClick={() => setReceiptImage(null)}
                        className="absolute top-2 right-2 h-8 w-8 flex items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  )}

                  <button 
                    type="submit" 
                    disabled={isSubmitting}
                    className={cn(
                      "w-full rounded-2xl py-5 text-lg font-bold text-white shadow-xl transition-all flex items-center justify-center gap-2",
                      isSubmitting ? "bg-zinc-400 cursor-not-allowed" : "bg-zinc-900 active:scale-[0.98]"
                    )}
                  >
                    {isSubmitting && <RefreshCw size={20} className="animate-spin" />}
                    {isSubmitting ? 'Processing...' : (editingTransaction ? 'Update Transaction' : 'Save Transaction')}
                  </button>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Category Modal */}
      <AnimatePresence>
        {isCategoryModalOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsCategoryModalOpen(false)} className="fixed inset-0 z-[60] bg-zinc-900/40 backdrop-blur-sm" />
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[70] w-[90%] max-w-md rounded-[32px] bg-white p-8 shadow-2xl">
              <h2 className="text-2xl font-bold mb-6">New Category</h2>
              <form onSubmit={handleAddCategory} className="space-y-4">
                <div className="flex gap-2 rounded-xl bg-zinc-100 p-1">
                  <button type="button" onClick={() => setNewCategoryType('expense')} className={cn("flex-1 rounded-lg py-2 text-xs font-semibold", newCategoryType === 'expense' ? "bg-white shadow-sm" : "text-zinc-500")}>Expense</button>
                  <button type="button" onClick={() => setNewCategoryType('income')} className={cn("flex-1 rounded-lg py-2 text-xs font-semibold", newCategoryType === 'income' ? "bg-white shadow-sm" : "text-zinc-500")}>Income</button>
                </div>
                <input type="text" placeholder="Category Name" value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} className="w-full rounded-xl bg-zinc-50 p-4 text-sm outline-none" />
                <div className="flex gap-3">
                  <button type="button" onClick={() => setIsCategoryModalOpen(false)} className="flex-1 py-4 text-sm font-bold text-zinc-500">Cancel</button>
                  <button type="submit" className="flex-1 rounded-xl bg-zinc-900 py-4 text-sm font-bold text-white">Add</button>
                </div>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

 const TransactionItem = ({ transaction, onDelete, onEdit }: { transaction: Transaction, onDelete: (id: number) => void | Promise<void>, onEdit: (t: Transaction) => void, key?: any }) => {
  const isExpense = transaction.type === 'expense';
  const [showImage, setShowImage] = useState(false);

  return (
    <div className="space-y-2">
      <motion.div layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="group flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm border border-zinc-100 transition-all hover:shadow-md">
        <div className="flex items-center gap-4">
          <div className={cn("flex h-12 w-12 items-center justify-center rounded-2xl", isExpense ? "bg-rose-50 text-rose-500" : "bg-emerald-50 text-emerald-500")}>
            {isExpense ? <ArrowDownRight size={24} /> : <ArrowUpRight size={24} />}
          </div>
          <div className="flex items-center gap-3">
            <div>
              <h4 className="font-semibold text-zinc-900">{transaction.category}</h4>
              <p className="text-xs text-zinc-500">{transaction.description || 'No description'} • {format(parseISO(transaction.date), 'MMM d')}</p>
              {transaction.is_recurring === 1 && <span className="text-[8px] uppercase tracking-tighter bg-zinc-100 px-1 rounded text-zinc-400">{transaction.frequency}</span>}
            </div>
            {transaction.receipt_image && (
              <button 
                onClick={() => setShowImage(!showImage)}
                className="h-10 w-10 rounded-lg overflow-hidden border border-zinc-100 shadow-sm active:scale-95 transition-transform"
              >
                <img src={transaction.receipt_image} alt="Receipt" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right mr-2">
            <p className={cn("font-bold", isExpense ? "text-rose-500" : "text-emerald-500")}>
              {isExpense ? '-' : '+'}{transaction.currency === 'USD' ? '$' : transaction.currency + ' '}{transaction.amount.toLocaleString()}
            </p>
          </div>
          <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
            <button onClick={() => onEdit(transaction)} className="p-2 text-zinc-300 hover:text-zinc-900"><Pencil size={16} /></button>
            <button onClick={() => onDelete(transaction.id)} className="p-2 text-zinc-300 hover:text-rose-500"><Trash2 size={16} /></button>
          </div>
        </div>
      </motion.div>
      
      <AnimatePresence>
        {showImage && transaction.receipt_image && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden rounded-2xl border border-zinc-100 bg-white"
          >
            <img src={transaction.receipt_image} alt="Full receipt" className="w-full h-auto" referrerPolicy="no-referrer" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
