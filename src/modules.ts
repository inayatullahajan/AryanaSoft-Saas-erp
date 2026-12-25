import { Warehouse, Gauge, FileText, ShoppingCart, Clipboard, Users, RefreshCw, DollarSign, Building2, ReceiptText, Truck, Landmark, BookOpen, MapPin, BarChart3, TrendingUp, Scale, Settings, UserCog, Info, type LucideIcon } from "lucide-react";
// Add a module here: side bar, menu and breadcrumb pick it up automatically.
export type Item = [name: string, icon: LucideIcon];
export type ConsoleName = "Customer" | "Supplier";
export const consoles: Record<ConsoleName, Item[]> = {
  Customer: [["Dashboard", Gauge], ["Sale Bill", FileText], ["Inventory", ShoppingCart], ["Warehouses", Warehouse], ["Bills Record", Clipboard], ["Customers", Users], ["Dasti", RefreshCw], ["Expenses", DollarSign], ["Assets", Building2], ["SOA", ReceiptText]],
  Supplier: [["Dashboard", Gauge], ["Purchase Bill", FileText], ["Bills Record", Clipboard], ["Suppliers", Truck], ["SOA", ReceiptText]],
};
export const globalItems: Item[] = [["Banks", Landmark], ["Cashbook", BookOpen], ["Area List", MapPin], ["Reports", BarChart3], ["Profit & Loss", TrendingUp], ["Financial", Scale], ["Settings", Settings], ["Staff", UserCog], ["Audit Log", Info]];
