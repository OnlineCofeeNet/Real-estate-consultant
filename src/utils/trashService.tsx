import React from 'react';
import { db } from '../db/db';
import toast from 'react-hot-toast';
import { DeletedItemRecord } from '../types';

export const moveToTrash = async (
  itemType: DeletedItemRecord['itemType'],
  itemId: number,
  itemTitle: string,
  data: any
) => {
  try {
    // 1. Add to deletedItems
    const trashId = await db.deletedItems.add({
      itemType,
      itemId,
      itemTitle,
      deletedAt: Date.now(),
      data: JSON.parse(JSON.stringify(data))
    });

    // 2. Remove from active table
    const deleteHandlers: Record<string, () => Promise<any>> = {
      contract: () => db.contracts.delete(Number(itemId)),
      customer: () => db.customers.delete(Number(itemId)),
      property: () => db.properties.delete(Number(itemId)),
      request: () => db.propertyRequests.delete(Number(itemId)),
      cheque: () => db.cheques.delete(Number(itemId)),
      expense: () => db.expenses.delete(Number(itemId)),
      other: () => Promise.resolve(),
    };
    if (deleteHandlers[itemType]) {
      await deleteHandlers[itemType]();
    }

    // 3. Show toast with undo button
    toast((t) => (
      <div className="flex items-center justify-between gap-3 text-xs" dir="rtl">
        <span>«{itemTitle}» به سطل بازیافت منتقل شد.</span>
        <button
          onClick={async () => {
            toast.dismiss(t.id);
            await restoreFromTrash(trashId);
          }}
          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shadow-xs"
        >
          بازگردانی
        </button>
      </div>
    ), { duration: 6000 });

    return true;
  } catch (err: any) {
    console.error('Error moving to trash:', err);
    toast.error('خطا در حذف آیتم: ' + err.message);
    return false;
  }
};

export const restoreFromTrash = async (trashId: number) => {
  try {
    const record = await db.deletedItems.get(trashId);
    if (!record) {
      toast.error('آیتم مورد نظر در سطل بازیافت یافت نشد');
      return false;
    }

    const { itemType, data } = record;
    const cleanData = { ...data };

    // Re-insert into original table
    const restoreHandlers: Record<string, () => Promise<any>> = {
      contract: () => db.contracts.put(cleanData),
      customer: () => db.customers.put(cleanData),
      property: () => db.properties.put(cleanData),
      request: () => db.propertyRequests.put(cleanData),
      cheque: () => db.cheques.put(cleanData),
      expense: () => db.expenses.put(cleanData),
      other: () => Promise.resolve(),
    };
    if (restoreHandlers[itemType]) {
      await restoreHandlers[itemType]();
    }

    // Remove from trash
    await db.deletedItems.delete(trashId);
    toast.success(`«${record.itemTitle}» با موفقیت بازیابی شد`);
    return true;
  } catch (err: any) {
    console.error('Error restoring from trash:', err);
    toast.error('خطا در بازیابی اطلاعات: ' + err.message);
    return false;
  }
};

export const permanentlyDeleteFromTrash = async (trashId: number) => {
  try {
    await db.deletedItems.delete(trashId);
    toast.success('آیتم برای همیشه حذف شد');
    return true;
  } catch (err: any) {
    toast.error('خطا در حذف نهایی: ' + err.message);
    return false;
  }
};

export const emptyAllTrash = async () => {
  try {
    await db.deletedItems.clear();
    toast.success('سطل بازیافت با موفقیت تخلیه شد');
    return true;
  } catch (err: any) {
    toast.error('خطا در تخلیه سطل بازیافت: ' + err.message);
    return false;
  }
};
