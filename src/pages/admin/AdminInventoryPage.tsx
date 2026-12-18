import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Package, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { PREVIEW_INVENTORY_DATA } from '@/lib/previewData';
import { formatDateIN, formatINR } from '@/lib/utils';
import type { HostelBranch } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Alert } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRegion } from '@/components/ui/table';

export function AdminInventoryPage() {
  const { activeTenant, isPreviewMode } = useAuth();
  const hasBackendOrPreview = isSupabaseConfigured || isPreviewMode;
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = React.useState<{ type: 'success' | 'destructive'; text: string } | null>(null);

  // Add item
  const [itemOpen, setItemOpen] = React.useState(false);
  const [itemName, setItemName] = React.useState('');
  const [itemCategory, setItemCategory] = React.useState('food');
  const [itemUnit, setItemUnit] = React.useState('kg');
  const [itemThreshold, setItemThreshold] = React.useState('10');

  // Stock txn
  const [txnItem, setTxnItem] = React.useState<{ id: string; name: string } | null>(null);
  const [txnType, setTxnType] = React.useState<'stock_in' | 'stock_out'>('stock_in');
  const [txnQty, setTxnQty] = React.useState('1');
  const [txnCost, setTxnCost] = React.useState('0');

  // Expense dialog
  const [expOpen, setExpOpen] = React.useState(false);
  const [expCategory, setExpCategory] = React.useState('Groceries & Kitchen');
  const [expDesc, setExpDesc] = React.useState('');
  const [expAmount, setExpAmount] = React.useState('');

  const query = useQuery({
    queryKey: ['admin_inventory', activeTenant?.id, isPreviewMode],
    enabled: Boolean(hasBackendOrPreview && activeTenant?.id),
    queryFn: async () => {
      if (isPreviewMode) return PREVIEW_INVENTORY_DATA;
      const tenantId = activeTenant!.id;
      const [itemsRes, expRes, branchesRes] = await Promise.all([
        supabase.from('inventory_items').select('*').eq('tenant_id', tenantId).order('name'),
        supabase.from('expenses').select('*').eq('tenant_id', tenantId).order('expense_date', { ascending: false }).limit(25),
        supabase.from('hostel_branches').select('*').eq('tenant_id', tenantId),
      ]);
      if (itemsRes.error) throw itemsRes.error;
      if (expRes.error) throw expRes.error;
      if (branchesRes.error) throw branchesRes.error;
      return {
        items: itemsRes.data ?? [],
        expenses: expRes.data ?? [],
        branches: (branchesRes.data ?? []) as HostelBranch[],
      };
    },
  });

  const addItemMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('inventory_items').insert({
        tenant_id: activeTenant!.id,
        name: itemName.trim(),
        category: itemCategory,
        unit: itemUnit.trim(),
        low_stock_threshold: Number(itemThreshold) || 5,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Inventory item added.' });
      setItemOpen(false);
      setItemName('');
      void queryClient.invalidateQueries({ queryKey: ['admin_inventory'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to add item' });
    },
  });

  const txnMutation = useMutation({
    mutationFn: async () => {
      if (!txnItem) return;
      const { error } = await supabase.rpc('record_inventory_transaction', {
        p_tenant_id: activeTenant!.id,
        p_item_id: txnItem.id,
        p_txn_type: txnType,
        p_quantity: Number(txnQty),
        p_unit_cost_inr: Number(txnCost || 0),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Stock level updated atomically.' });
      setTxnItem(null);
      void queryClient.invalidateQueries({ queryKey: ['admin_inventory'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Stock transaction failed' });
    },
  });

  const expenseMutation = useMutation({
    mutationFn: async () => {
      const branchId = query.data?.branches[0]?.id;
      if (!branchId) throw new Error('No branch found');
      const { error } = await supabase.from('expenses').insert({
        tenant_id: activeTenant!.id,
        branch_id: branchId,
        category: expCategory,
        description: expDesc.trim(),
        amount_inr: Number(expAmount),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Expense recorded.' });
      setExpOpen(false);
      setExpDesc('');
      setExpAmount('');
      void queryClient.invalidateQueries({ queryKey: ['admin_inventory'] });
    },
    onError: (err) => {
      setFeedback({ type: 'destructive', text: err instanceof Error ? err.message : 'Failed to record expense' });
    },
  });

  const lowStockCount = (query.data?.items ?? []).filter(
    (i) => Number(i.current_stock) <= Number(i.low_stock_threshold),
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory &amp; Expenses</h1>
          <p className="text-sm text-muted-foreground">
            Track food, cleaning, electrical, and furniture stock with low-stock alerts and expense records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setExpOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record Expense
          </Button>
          <Button onClick={() => setItemOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Stock Item
          </Button>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.type}>{feedback.text}</Alert> : null}
      {lowStockCount > 0 ? (
        <Alert variant="warning" title="Low-stock alert">
          {lowStockCount} inventory item(s) are at or below their minimum threshold.
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Stock Ledger</CardTitle>
          <CardDescription>Stock additions and deductions validate available quantities atomically.</CardDescription>
        </CardHeader>
        <CardContent>
          {!hasBackendOrPreview ? (
            <Alert variant="warning">Connect Supabase in <code>.env.local</code> to manage inventory.</Alert>
          ) : (query.data?.items ?? []).length === 0 ? (
            <EmptyState
              icon={Package}
              title="No inventory items yet"
              description="Add food grains, cleaning supplies, and hostel equipment to track stock levels."
            />
          ) : (
            <TableRegion label="Inventory items">
              <Table>
                <TableCaption>Hostel inventory stock levels</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Current Stock</TableHead>
                    <TableHead>Alert Level</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(query.data?.items ?? []).map((item) => {
                    const isLow = Number(item.current_stock) <= Number(item.low_stock_threshold);
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="font-semibold">{item.name}</TableCell>
                        <TableCell className="capitalize">{item.category}</TableCell>
                        <TableCell>
                          <span className="font-medium">
                            {item.current_stock} {item.unit}
                          </span>
                        </TableCell>
                        <TableCell>
                          {isLow ? (
                            <Badge variant="destructive">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              Low (≤ {item.low_stock_threshold})
                            </Badge>
                          ) : (
                            <Badge variant="success">Healthy</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setTxnItem({ id: item.id, name: item.name })}
                          >
                            Adjust Stock
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Hostel Expenses</CardTitle>
          <CardDescription>Operational expenditures used in Income &amp; Expense reports</CardDescription>
        </CardHeader>
        <CardContent>
          {(query.data?.expenses ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No expenses recorded yet.</p>
          ) : (
            <TableRegion label="Hostel expenses">
              <Table>
                <TableCaption>Recent hostel expenses</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(query.data?.expenses ?? []).map((exp) => (
                    <TableRow key={exp.id}>
                      <TableCell>{formatDateIN(exp.expense_date)}</TableCell>
                      <TableCell>{exp.category}</TableCell>
                      <TableCell>{exp.description}</TableCell>
                      <TableCell className="text-right font-medium">{formatINR(Number(exp.amount_inr))}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRegion>
          )}
        </CardContent>
      </Card>

      {/* Add Item Dialog */}
      <Dialog open={itemOpen} onOpenChange={setItemOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Inventory Item</DialogTitle>
            <DialogDescription>Track consumable or equipment quantities.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-name">Item Name</Label>
              <Input id="inv-name" placeholder="Basmati Rice" value={itemName} onChange={(e) => setItemName(e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inv-cat">Category</Label>
                <NativeSelect id="inv-cat" value={itemCategory} onChange={(e) => setItemCategory(e.target.value)}>
                  <option value="food">Food</option>
                  <option value="cleaning">Cleaning</option>
                  <option value="equipment">Equipment</option>
                  <option value="furniture">Furniture</option>
                  <option value="electrical">Electrical</option>
                  <option value="other">Other</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-unit">Unit</Label>
                <Input id="inv-unit" value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-thresh">Low Alert</Label>
                <Input id="inv-thresh" inputMode="decimal" value={itemThreshold} onChange={(e) => setItemThreshold(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setItemOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!itemName.trim() || addItemMutation.isPending} onClick={() => addItemMutation.mutate()}>
              Save Item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Stock Transaction Dialog */}
      <Dialog open={Boolean(txnItem)} onOpenChange={(open) => !open && setTxnItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Stock — {txnItem?.name}</DialogTitle>
            <DialogDescription>Prevents negative stock balances via database locking.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="txn-type">Transaction Type</Label>
              <NativeSelect
                id="txn-type"
                value={txnType}
                onChange={(e) => setTxnType(e.target.value as 'stock_in' | 'stock_out')}
              >
                <option value="stock_in">Stock Addition (Purchase)</option>
                <option value="stock_out">Stock Deduction (Issued)</option>
              </NativeSelect>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="txn-qty">Quantity</Label>
                <Input id="txn-qty" inputMode="decimal" value={txnQty} onChange={(e) => setTxnQty(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="txn-cost">Unit Cost (INR)</Label>
                <Input id="txn-cost" inputMode="decimal" value={txnCost} onChange={(e) => setTxnCost(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTxnItem(null)}>
              Cancel
            </Button>
            <Button disabled={txnMutation.isPending} onClick={() => txnMutation.mutate()}>
              Record Transaction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Expense Dialog */}
      <Dialog open={expOpen} onOpenChange={setExpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Operational Expense</DialogTitle>
            <DialogDescription>Logged directly to hostel financial ledger.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="exp-cat">Category</Label>
              <Input id="exp-cat" value={expCategory} onChange={(e) => setExpCategory(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-desc">Description</Label>
              <Input id="exp-desc" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-amt">Amount (INR)</Label>
              <Input id="exp-amt" inputMode="decimal" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExpOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!expDesc.trim() || Number(expAmount) <= 0 || expenseMutation.isPending}
              onClick={() => expenseMutation.mutate()}
            >
              Save Expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
