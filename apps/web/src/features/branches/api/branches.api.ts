import { apiRequestOrThrow } from '../../../lib/api-client';
import type {
  Branch,
  BranchDetail,
  CreateBranchRequest,
  UpdateBranchRequest,
} from './branches.types';

export async function listBranches(businessId: string): Promise<Branch[]> {
  const result = await apiRequestOrThrow<Branch[]>(`/v1/businesses/${businessId}/branches`);
  return result || [];
}

export async function getBranch(businessId: string, branchId: string): Promise<BranchDetail> {
  const result = await apiRequestOrThrow<BranchDetail>(
    `/v1/businesses/${businessId}/branches/${branchId}`,
  );
  if (!result) throw new Error('Branch not found');
  return result;
}

export async function createBranch(businessId: string, data: CreateBranchRequest): Promise<Branch> {
  const result = await apiRequestOrThrow<Branch>(`/v1/businesses/${businessId}/branches`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!result) throw new Error('Failed to create branch');
  return result;
}

export async function updateBranch(
  businessId: string,
  branchId: string,
  data: UpdateBranchRequest,
): Promise<Branch> {
  const result = await apiRequestOrThrow<Branch>(
    `/v1/businesses/${businessId}/branches/${branchId}`,
    {
      method: 'PUT',
      body: JSON.stringify(data),
    },
  );
  if (!result) throw new Error('Failed to update branch');
  return result;
}

export async function deactivateBranch(businessId: string, branchId: string): Promise<Branch> {
  const result = await apiRequestOrThrow<Branch>(
    `/v1/businesses/${businessId}/branches/${branchId}/deactivate`,
    {
      method: 'POST',
    },
  );
  if (!result) throw new Error('Failed to deactivate branch');
  return result;
}

export async function reactivateBranch(businessId: string, branchId: string): Promise<Branch> {
  const result = await apiRequestOrThrow<Branch>(
    `/v1/businesses/${businessId}/branches/${branchId}/reactivate`,
    {
      method: 'POST',
    },
  );
  if (!result) throw new Error('Failed to reactivate branch');
  return result;
}

export async function deleteBranch(businessId: string, branchId: string): Promise<void> {
  await apiRequestOrThrow(`/v1/businesses/${businessId}/branches/${branchId}`, {
    method: 'DELETE',
  });
}
