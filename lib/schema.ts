export const businessFields = {
  enterprise: { label: "Enterprise name", aliases: ["enterprise_name", "name_of_enterprise", "unit_name", "business_name", "firm_name", "udyam_enterprise_name"] },
  registration: { label: "Udyam registration number", aliases: ["udyam_registration_number", "udyam_registration_no", "udyam_number", "udyam_reg_no", "udyam_no", "udyam_registration"] },
  classification: { label: "Classification", aliases: ["enterprise_classification", "enterprise_type", "classification", "msme_category", "enterprise_category", "category_of_enterprise", "type_of_enterprise"] },
  industry: { label: "Industry", aliases: ["industry", "industry_name", "industry_description", "nic_description", "nic_2_digit_description", "industry_sector", "nic_code"] },
  activity: { label: "Business activity", aliases: ["major_activity", "business_activity", "activity", "nature_of_activity", "activities"] },
  state: { label: "State", aliases: ["state", "state_name", "state_ut", "state_ut_name"] },
  district: { label: "District", aliases: ["district", "district_name"] },
  city: { label: "City", aliases: ["city", "city_name", "town", "town_name"] },
  address: { label: "Business address", aliases: ["business_address", "enterprise_address", "unit_address", "official_address_of_enterprise", "communication_address"] },
  pin: { label: "PIN code", aliases: ["pin_code", "pincode", "postal_code"] },
  date: { label: "Registration date", aliases: ["registration_date", "date_of_registration", "udyam_registration_date", "date_of_udyam_registration"] },
} as const;

export type Field = keyof typeof businessFields;
export type Business = Partial<Record<Field, string>>;
export type Dataset = {
  kind: "directory" | "summary" | "unknown";
  title: string | null;
  total: number | null;
  fields: string[];
  columns: Field[];
  filters: Field[];
  records: Business[];
  fetched: number;
  lastSuccess: string;
};

export type ApiError = { error: string; code: string };
