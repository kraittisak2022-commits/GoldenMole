import { supabase } from '../lib/supabase';
import { Employee, Transaction, LandProject, AppSettings, AdminUser, AdminLog, AdminUiTheme, WorkPlan, OrderSourceLimit } from '../types';
import { parseOrderSourceLimit } from '../utils/siteAccess';
import { coercePositionSources } from '../utils/advanceEmployeeFilter';
import { resolveCarsForSave } from '../utils/appSettingsCarsGuard';
import { visibleIncomeTypes } from '../utils/incomeTypes';
import {
    catalogFromCarsAndDrivers,
    vehiclesToCarsAndDrivers,
    type VehicleCatalogRow,
} from '../utils/vehicleCatalog';

// ============================================
// Helper: camelCase <-> snake_case conversion
// ============================================
const toSnake = (str: string) => str.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
const toCamel = (str: string) => str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

const keysToSnake = (obj: any): any => {
    if (Array.isArray(obj)) return obj.map(keysToSnake);
    if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
        return Object.fromEntries(
            Object.entries(obj).map(([k, v]) => [toSnake(k), (typeof v === 'object' && v !== null && !Array.isArray(v)) ? keysToSnake(v) : v])
        );
    }
    return obj;
};

const keysToCamel = (obj: any): any => {
    if (Array.isArray(obj)) return obj.map(keysToCamel);
    if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
        return Object.fromEntries(
            Object.entries(obj).map(([k, v]) => [toCamel(k), (typeof v === 'object' && v !== null && !Array.isArray(v)) ? keysToCamel(v) : v])
        );
    }
    return obj;
};

/** แถวจาก Supabase (snake_case) → Transaction — ใช้ realtime / sync */
export const transactionFromDbRow = (row: Record<string, unknown>): Transaction => keysToCamel(row) as Transaction;

// ============================================
// EMPLOYEES
// ============================================
const normalizeEmployeeRow = (row: Record<string, unknown>): Employee => {
    const emp = keysToCamel(row) as Employee;
    const positions = coercePositionSources(emp.positions, emp.position);
    return { ...emp, positions };
};

export const fetchEmployees = async (): Promise<Employee[]> => {
    const { data, error } = await supabase.from('employees').select('*').order('created_at');
    if (error) { console.error('fetchEmployees error:', error); return []; }
    return (data || []).map(normalizeEmployeeRow);
};

export const saveEmployee = async (emp: Employee): Promise<boolean> => {
    const row = keysToSnake(emp);
    // Ensure JSON fields are arrays
    if (!row.salary_history) row.salary_history = [];
    if (!row.kpi_history) row.kpi_history = [];
    // Remove computed fields
    delete row.full_days; delete row.half_days; delete row.income; delete row.net;
    delete row.ot; delete row.adv; delete row.special; delete row.base_pay; delete row.is_paid;
    const { error } = await supabase.from('employees').upsert(row, { onConflict: 'id' });
    if (error) { console.error('saveEmployee error:', error); return false; }
    return true;
};

export const deleteEmployee = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('employees').delete().eq('id', id);
    if (error) { console.error('deleteEmployee error:', error); return false; }
    return true;
};

// ============================================
// TRANSACTIONS
// ============================================

/** คอลัมน์ที่มีใน public.transactions — กรองฟิลด์ UI-only ที่ไม่มีใน DB (เช่น labor_general_work_notes) */
const TRANSACTION_TABLE_COLUMNS = new Set([
    'id', 'date', 'type', 'category', 'sub_category', 'description', 'amount',
    'employee_id', 'employee_ids', 'driver_id', 'driver_name', 'driver_wage', 'vehicle_wage', 'vehicle_id', 'vehicle_name',
    'quantity', 'unit', 'unit_price', 'project_id', 'mileage', 'image_url', 'location',
    'labor_status', 'work_type', 'work_type_by_employee', 'work_assignments', 'custom_work_categories',
    'ot_amount', 'advance_amount', 'special_amount', 'ot_hours', 'ot_description',
    'leave_reason', 'leave_days', 'note', 'work_details', 'fuel_type', 'fuel_movement', 'fuel_tank',
    'payroll_period', 'payroll_snapshot', 'payroll_lock_action', 'unlocked_by_admin_id',
    'unlocked_by_admin_name', 'unlocked_at',
    'machine_id', 'machine_hours', 'machine_work_type',
    'sand_morning', 'sand_afternoon', 'sand_machine_type', 'sand_operators', 'sand_transport',
    'drums_obtained', 'drums_washed_at_home', 'sand_work_start', 'sand_morning_start',
    'sand_afternoon_start', 'sand_evening_end',
    'trip_count', 'trip_morning', 'trip_afternoon', 'cubic_per_trip', 'total_cubic',
    'per_car_trips', 'per_car_cubic', 'trip_billing_mode',
    'event_type', 'event_priority', 'event_time', 'income_payment_status',
    'sand_batch_id', 'sand_home_batch_usages', 'created_at',
]);

/** แปลง Transaction → แถว Supabase (ตัดคอลัมน์ที่ไม่มีในตาราง) */
export const prepareTransactionForDb = (t: Transaction): Record<string, unknown> => {
    const row = keysToSnake(t) as Record<string, unknown>;
    if (row.employee_ids && !Array.isArray(row.employee_ids)) row.employee_ids = [];
    if (row.sand_operators && !Array.isArray(row.sand_operators)) row.sand_operators = [];
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
        if (!TRANSACTION_TABLE_COLUMNS.has(key)) continue;
        if (value === undefined) continue;
        out[key] = value;
    }
    // Preserve work_assignments JSON verbatim — mobile count app uses camelCase keys (lapTimes).
    if (t.workAssignments !== undefined) out.work_assignments = t.workAssignments;
    const vehicleId = typeof out.vehicle_id === 'string' ? out.vehicle_id.trim() : '';
    const vehicleName = typeof out.vehicle_name === 'string' ? out.vehicle_name.trim() : '';
    if (vehicleId && !vehicleName && !vehicleId.startsWith('v_')) {
        out.vehicle_name = vehicleId;
    }
    return out;
};

/** PostgREST ตัดผลลัพธ์ที่ 1000 แถวต่อคำขอ — ต้องดึงทีละหน้า ไม่งั้นแถวเก่าหาย */
const TRANSACTIONS_PAGE_SIZE = 1000;

export const fetchTransactions = async (): Promise<Transaction[]> => {
    const all: Record<string, unknown>[] = [];
    for (let from = 0; ; from += TRANSACTIONS_PAGE_SIZE) {
        const { data, error } = await supabase
            .from('transactions')
            .select('*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, from + TRANSACTIONS_PAGE_SIZE - 1);
        if (error) {
            console.error('fetchTransactions error:', error);
            throw error;
        }
        const page = data || [];
        all.push(...page);
        if (page.length < TRANSACTIONS_PAGE_SIZE) break;
    }
    return all.map(keysToCamel);
};

/** Conflict check for offline queue — fetch only the queued ids (not the full table). */
export const fetchTransactionsByIds = async (ids: string[]): Promise<Transaction[]> => {
    const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
    if (unique.length === 0) return [];
    const { data, error } = await supabase.from('transactions').select('*').in('id', unique);
    if (error) {
        console.error('fetchTransactionsByIds error:', error);
        return [];
    }
    return (data || []).map(keysToCamel);
};

export const saveTransaction = async (t: Transaction): Promise<boolean> => {
    const row = prepareTransactionForDb(t);
    const { data, error } = await supabase
        .from('transactions')
        .upsert(row, { onConflict: 'id' })
        .select('id');
    if (error) {
        console.error('saveTransaction error:', error.message || error);
        return false;
    }
    if (!data || data.length === 0) {
        console.warn('saveTransaction: upsert ok but select returned no rows');
    }
    return true;
};

export const deleteTransaction = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('transactions').delete().eq('id', id);
    if (error) { console.error('deleteTransaction error:', error); return false; }
    return true;
};

/** ลบรายการธุรกรรมทั้งหมด (ใช้ตอนล้างข้อมูลที่บันทึก) */
export const deleteAllTransactions = async (): Promise<void> => {
    const { data } = await supabase.from('transactions').select('id');
    const ids = (data || []).map((r: any) => r.id);
    for (const id of ids) await deleteTransaction(id);
};

// ============================================
// LAND PROJECTS
// ============================================
export const fetchProjects = async (): Promise<LandProject[]> => {
    const { data, error } = await supabase.from('land_projects').select('*').order('created_at');
    if (error) { console.error('fetchProjects error:', error); return []; }
    return (data || []).map((row: any) => {
        const camel = keysToCamel(row);
        // Map group_name -> group
        camel.group = camel.groupName;
        delete camel.groupName;
        camel.sellerName = camel.sellerName;
        camel.titleDeed = camel.titleDeed;
        camel.sqWah = camel.sqWah;
        camel.fullPrice = camel.fullPrice;
        camel.purchaseDate = camel.purchaseDate;
        return camel;
    });
};

export const saveProject = async (p: LandProject): Promise<boolean> => {
    const row: any = keysToSnake(p);
    // Map group -> group_name (avoid SQL reserved word conflict)
    if (row.group !== undefined) {
        row.group_name = row.group;
        delete row.group;
    }
    const { error } = await supabase.from('land_projects').upsert(row, { onConflict: 'id' });
    if (error) { console.error('saveProject error:', error); return false; }
    return true;
};

export const deleteProject = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('land_projects').delete().eq('id', id);
    if (error) { console.error('deleteProject error:', error); return false; }
    return true;
};

/** ลบโครงการที่ดินทั้งหมด (ใช้ตอนล้างข้อมูลที่บันทึก) */
export const deleteAllProjects = async (): Promise<void> => {
    const { data } = await supabase.from('land_projects').select('id');
    const ids = (data || []).map((r: any) => r.id);
    for (const id of ids) await deleteProject(id);
};

// ============================================
// APP SETTINGS (Singleton)
// ============================================
const mapVehicleRow = (row: Record<string, unknown>): VehicleCatalogRow => ({
    id: String(row.id ?? ''),
    name: String(row.name ?? '').trim(),
    defaultDriverId: String(row.default_driver_id ?? '').trim() || null,
    sortOrder: Number(row.sort_order ?? 0) || 0,
});

export const fetchVehicles = async (): Promise<VehicleCatalogRow[]> => {
    const { data, error } = await supabase
        .from('vehicles')
        .select('id, name, default_driver_id, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });
    if (error) {
        console.error('fetchVehicles error:', error);
        return [];
    }
    return (data || []).map(mapVehicleRow).filter((row) => row.id && row.name);
};

const overlaySettingsFromVehicles = (s: AppSettings, rows: VehicleCatalogRow[]): AppSettings => {
    if (rows.length === 0) return { ...s, vehicleCatalog: s.vehicleCatalog ?? [] };
    const overlay = vehiclesToCarsAndDrivers(rows);
    return {
        ...s,
        cars: overlay.cars,
        appDefaults: {
            ...(s.appDefaults || {}),
            vehicleDefaultDrivers: overlay.vehicleDefaultDrivers,
        },
        vehicleCatalog: rows,
    };
};

const mirrorVehiclesToAppSettingsJson = async (rows: VehicleCatalogRow[]): Promise<boolean> => {
    const overlay = vehiclesToCarsAndDrivers(rows);
    const { data, error: readError } = await supabase
        .from('app_settings')
        .select('app_defaults')
        .eq('id', 'default')
        .maybeSingle();
    if (readError) {
        console.error('mirrorVehiclesToAppSettingsJson read error:', readError);
        return false;
    }
    const defaults = (data?.app_defaults && typeof data.app_defaults === 'object')
        ? { ...(data.app_defaults as Record<string, unknown>) }
        : {};
    defaults.vehicleDefaultDrivers = overlay.vehicleDefaultDrivers;
    const { error } = await supabase
        .from('app_settings')
        .update({
            cars: overlay.cars,
            app_defaults: defaults,
            updated_at: new Date().toISOString(),
        })
        .eq('id', 'default');
    if (error) {
        console.error('mirrorVehiclesToAppSettingsJson write error:', error);
        return false;
    }
    return true;
};

export const replaceVehicleCatalog = async (
    cars: string[],
    drivers: Record<string, string>,
): Promise<boolean> => {
    const existing = await fetchVehicles();
    const next = catalogFromCarsAndDrivers(cars, drivers, existing);
    const nextIds = new Set(next.map((row) => row.id));
    for (const row of existing) {
        if (nextIds.has(row.id)) continue;
        const { error } = await supabase.from('vehicles').delete().eq('id', row.id);
        if (error) {
            console.error('replaceVehicleCatalog delete error:', error);
            return false;
        }
    }
    if (next.length > 0) {
        const payload = next.map((row) => ({
            id: row.id,
            name: row.name,
            default_driver_id: row.defaultDriverId,
            sort_order: row.sortOrder,
            updated_at: new Date().toISOString(),
        }));
        const { error } = await supabase.from('vehicles').upsert(payload, { onConflict: 'id' });
        if (error) {
            console.error('replaceVehicleCatalog upsert error:', error);
            return false;
        }
    }
    const saved = await fetchVehicles();
    await mirrorVehiclesToAppSettingsJson(saved);
    return true;
};

export const fetchSettings = async (): Promise<AppSettings | null> => {
    const { data, error } = await supabase.from('app_settings').select('*').eq('id', 'default').single();
    if (error) {
        if (error.code === 'PGRST116') return null; // No rows
        console.error('fetchSettings error:', error);
        return null;
    }
    if (!data) return null;
    const s: AppSettings = {
        appName: data.app_name,
        appSubtext: data.app_subtext,
        appIcon: data.app_icon,
        appIconDark: data.app_icon_dark,
        cars: data.cars || [],
        jobDescriptions: data.job_descriptions || [],
        incomeTypes: visibleIncomeTypes(data.income_types || []),
        expenseTypes: data.expense_types || [],
        maintenanceTypes: data.maintenance_types || [],
        locations: data.locations || [],
        landGroups: data.land_groups || [],
        employeePositions: data.employee_positions || [],
        versionNotes: data.version_notes || [],
        fuelOpeningStockLiters: data.fuel_opening_stock || undefined,
        orgProfile: data.org_profile || undefined,
        appDefaults: data.app_defaults || undefined,
    };
    const vehicles = await fetchVehicles();
    return overlaySettingsFromVehicles(s, vehicles);
};

export const saveSettings = async (s: AppSettings): Promise<boolean> => {
    const existing = await fetchSettings();
    const vehicleRows = await fetchVehicles();
    const fromTable = vehicleRows.length > 0 ? vehiclesToCarsAndDrivers(vehicleRows) : null;
    const cars = fromTable
        ? fromTable.cars
        : resolveCarsForSave(s.cars, existing?.cars);
    const appDefaults = {
        ...(s.appDefaults ?? {}),
        vehicleDefaultDrivers: fromTable
            ? fromTable.vehicleDefaultDrivers
            : (s.appDefaults?.vehicleDefaultDrivers ?? existing?.appDefaults?.vehicleDefaultDrivers ?? {}),
    };
    const row = {
        id: 'default',
        app_name: s.appName,
        app_subtext: s.appSubtext,
        app_icon: s.appIcon,
        app_icon_dark: s.appIconDark || '',
        cars,
        job_descriptions: s.jobDescriptions,
        income_types: s.incomeTypes,
        expense_types: s.expenseTypes,
        maintenance_types: s.maintenanceTypes,
        locations: s.locations,
        land_groups: s.landGroups,
        employee_positions: s.employeePositions ?? [],
        version_notes: s.versionNotes ?? [],
        fuel_opening_stock: s.fuelOpeningStockLiters ?? {
            Diesel: 0,
            Benzine: 0,
            DieselReserve: 100,
            BenzineReserve: 0,
        },
        org_profile: s.orgProfile ?? {},
        app_defaults: appDefaults,
        updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('app_settings').upsert(row, { onConflict: 'id' });
    if (error) { console.error('saveSettings error:', error); return false; }
    return true;
};

// ============================================
// ADMIN USERS
// ============================================
const mapAdminUserRow = (row: any): AdminUser => ({
    id: row.id,
    username: row.username,
    password: row.password,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
    lastLogin: row.last_login,
    avatar: row.avatar,
    mustChangePassword: !!row.must_change_password,
    uiTheme: (row.ui_theme as AdminUiTheme | undefined) || 'system',
    sessionActive: !!row.session_active,
    lastClientSurface: (row.last_client_surface as 'select' | 'desktop' | 'mobile' | null) || 'select',
    allowedApps: Array.isArray(row.allowed_apps) ? row.allowed_apps : null,
    orderSource: parseOrderSourceLimit(row.order_source),
});

export interface AdminFetchResult {
    ok: boolean;
    admins: AdminUser[];
    errorMessage?: string;
}

export const fetchAdminsWithStatus = async (): Promise<AdminFetchResult> => {
    const { data, error } = await supabase.from('admin_users').select('*').order('created_at');
    if (error) {
        console.error('fetchAdminsWithStatus error:', error);
        return {
            ok: false,
            admins: [],
            errorMessage: error.message || 'read admin_users failed',
        };
    }
    return { ok: true, admins: (data || []).map(mapAdminUserRow) };
};

export const fetchAdmins = async (): Promise<AdminUser[]> => {
    const { data, error } = await supabase.from('admin_users').select('*').order('created_at');
    if (error) { console.error('fetchAdmins error:', error); return []; }
    return (data || []).map(mapAdminUserRow);
};

export const saveAdmin = async (admin: AdminUser): Promise<boolean> => {
    const row = {
        id: admin.id,
        username: admin.username,
        password: admin.password,
        display_name: admin.displayName,
        role: admin.role,
        created_at: admin.createdAt,
        last_login: admin.lastLogin || null,
        avatar: admin.avatar || null,
        must_change_password: admin.mustChangePassword ?? false,
        ui_theme: admin.uiTheme ?? 'system',
        session_active: admin.sessionActive ?? false,
        last_client_surface: admin.lastClientSurface ?? 'select',
    };
    const { error } = await supabase.from('admin_users').upsert(row, { onConflict: 'id' });
    if (error) { console.error('saveAdmin error:', error); return false; }
    return true;
};

/** saveAdmin never writes allowed_apps: it upserts whole rows, often from a cached admin list. */
export const saveAdminAllowedApps = async (id: string, allowedApps: string[] | null): Promise<boolean> => {
    const { error } = await supabase.from('admin_users').update({ allowed_apps: allowedApps }).eq('id', id);
    if (error) { console.error('saveAdminAllowedApps error:', error); return false; }
    return true;
};

/** Like allowed_apps, saveAdmin never writes order_source. */
export const saveAdminOrderSource = async (id: string, orderSource: OrderSourceLimit | null): Promise<boolean> => {
    const { error } = await supabase.from('admin_users').update({ order_source: orderSource }).eq('id', id);
    if (error) { console.error('saveAdminOrderSource error:', error); return false; }
    return true;
};

export const fetchAdminSiteAccess = async (id: string): Promise<Pick<AdminUser, 'role' | 'allowedApps'> | null> => {
    const { data, error } = await supabase.from('admin_users').select('role, allowed_apps').eq('id', id).maybeSingle();
    if (error || !data) return null;
    return { role: data.role, allowedApps: Array.isArray(data.allowed_apps) ? data.allowed_apps : null };
};

export const deleteAdmin = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('admin_users').delete().eq('id', id);
    if (error) { console.error('deleteAdmin error:', error); return false; }
    return true;
};

// ============================================
// ADMIN LOGS
// ============================================
export const fetchAdminLogs = async (): Promise<AdminLog[]> => {
    const { data, error } = await supabase.from('admin_logs').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) { console.error('fetchAdminLogs error:', error); return []; }
    return (data || []).map((row: any) => ({
        id: row.id,
        adminId: row.admin_id,
        adminName: row.admin_name,
        action: row.action,
        details: row.details,
        timestamp: row.timestamp,
    }));
};

export const saveAdminLog = async (log: AdminLog): Promise<boolean> => {
    const row = {
        id: log.id,
        admin_id: log.adminId,
        admin_name: log.adminName,
        action: log.action,
        details: log.details,
        timestamp: log.timestamp,
    };
    const { error } = await supabase.from('admin_logs').insert(row);
    if (error) { console.error('saveAdminLog error:', error); return false; }
    return true;
};

// ============================================
// WORK PLANS
// ============================================
export const fetchWorkPlansByAdmin = async (adminId: string): Promise<WorkPlan[]> => {
    const { data, error } = await supabase
        .from('work_plans')
        .select('*')
        .eq('admin_id', adminId)
        .order('plan_date', { ascending: false })
        .order('created_at', { ascending: false });
    if (error) { console.error('fetchWorkPlansByAdmin error:', error); return []; }
    return (data || []).map((row: any) => ({
        id: row.id,
        adminId: row.admin_id,
        title: row.title,
        note: row.note || undefined,
        planDate: row.plan_date,
        scope: row.scope,
        status: row.status,
        lane: row.lane,
        carryHistory: row.carry_history || [],
        workType: row.work_type || undefined,
        createdAt: row.created_at,
        updatedAt: row.updated_at || undefined,
    }));
};

export const saveWorkPlan = async (plan: WorkPlan): Promise<boolean> => {
    const row = {
        id: plan.id,
        admin_id: plan.adminId,
        title: plan.title,
        note: plan.note || '',
        plan_date: plan.planDate,
        scope: plan.scope,
        status: plan.status,
        lane: plan.lane,
        carry_history: plan.carryHistory || [],
        work_type: plan.workType || '',
        created_at: plan.createdAt,
        updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('work_plans').upsert(row, { onConflict: 'id' });
    if (error) { console.error('saveWorkPlan error:', error); return false; }
    return true;
};

export const deleteWorkPlan = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('work_plans').delete().eq('id', id);
    if (error) { console.error('deleteWorkPlan error:', error); return false; }
    return true;
};

// ============================================
// SEED DATA (first-time initialization)
// ============================================
export const seedDefaultData = async (
    defaultEmployees: Employee[],
    defaultTransactions: Transaction[],
    defaultProjects: LandProject[],
    defaultSettings: AppSettings,
    defaultAdmins: AdminUser[]
): Promise<void> => {
    // Check if data already exists. A failed count is not an empty table —
    // seeding then overwrites real rows that share the sample ids.
    const { count: empCount, error: empCountError } = await supabase.from('employees').select('*', { count: 'exact', head: true });
    const { count: settingsCount, error: settingsCountError } = await supabase.from('app_settings').select('*', { count: 'exact', head: true });
    const { count: adminCount, error: adminCountError } = await supabase.from('admin_users').select('*', { count: 'exact', head: true });

    if (empCountError) console.error('seedDefaultData employee count failed:', empCountError);
    else if (empCount === 0) {
        console.log('Seeding employees...');
        for (const emp of defaultEmployees) {
            await saveEmployee(emp);
        }
    }

    if (settingsCountError) console.error('seedDefaultData settings count failed:', settingsCountError);
    else if (settingsCount === 0) {
        console.log('Seeding settings...');
        await saveSettings(defaultSettings);
    }

    if (adminCountError) console.error('seedDefaultData admin count failed:', adminCountError);
    else if (adminCount === 0) {
        console.log('Seeding admin users...');
        for (const admin of defaultAdmins) {
            await saveAdmin(admin);
        }
    }

    // Seed transactions
    const { count: txCount, error: txCountError } = await supabase.from('transactions').select('*', { count: 'exact', head: true });
    if (txCountError) console.error('seedDefaultData transaction count failed:', txCountError);
    else if (txCount === 0) {
        console.log('Seeding transactions...');
        for (const tx of defaultTransactions) {
            await saveTransaction(tx);
        }
    }

    // Seed projects only when non-empty defaults are explicitly provided
    if (defaultProjects.length > 0) {
        const { count: projCount, error: projCountError } = await supabase.from('land_projects').select('*', { count: 'exact', head: true });
        if (projCountError) console.error('seedDefaultData project count failed:', projCountError);
        else if (projCount === 0) {
            console.log('Seeding land projects...');
            for (const proj of defaultProjects) {
                await saveProject(proj);
            }
        }
    }

    console.log('Database seed check complete.');
};
