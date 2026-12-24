import type { Diet } from "../config/enums";

// Everything here is made up.

export const STAFF: [role: string, email: string, name: string, title: string][] = [
  ["owner", "owner", "Devendra Rathore", "Owner"],
  ["manager", "manager", "Kavita Shekhawat", "General manager"],
  ["front_desk", "front.desk", "Rohan Mathur", "Front office"],
  ["front_desk", "front.desk2", "Sneha Purohit", "Front office"],
  ["accounts", "accounts", "Mahesh Agrawal", "Accounts"],
  ["housekeeping_lead", "housekeeping.lead", "Sunita Kanwar", "Housekeeping supervisor"],
  ["housekeeper", "housekeeper", "Geeta Saini", "Room attendant"],
  ["housekeeper", "housekeeper2", "Ramesh Meena", "Room attendant"],
  ["housekeeper", "housekeeper3", "Lakshmi Gurjar", "Room attendant"],
  ["maintenance", "maintenance", "Bhanwar Lal", "Technician"],
  ["kitchen", "kitchen", "Imran Qureshi", "Chef"],
];

export const GUESTS: [name: string, city: string, state: string][] = [
  ["Aarav Mehta", "Mumbai", "Maharashtra"], ["Priya Nair", "Kochi", "Kerala"], ["Harpreet Singh Gill", "Ludhiana", "Punjab"], ["Ananya Banerjee", "Kolkata", "West Bengal"],
  ["Karthik Subramanian", "Chennai", "Tamil Nadu"], ["Fatima Sheikh", "Hyderabad", "Telangana"], ["Vikram Deshmukh", "Pune", "Maharashtra"], ["Ishita Gupta", "New Delhi", "Delhi"],
  ["Joseph D'Souza", "Panaji", "Goa"], ["Meenakshi Iyer", "Bengaluru", "Karnataka"], ["Rajat Khandelwal", "Udaipur", "Rajasthan"], ["Sana Mirza", "Lucknow", "Uttar Pradesh"],
  ["Tenzin Dorjee", "Gangtok", "Sikkim"], ["Neha Chaudhary", "Gurugram", "Haryana"], ["Arjun Reddy", "Vijayawada", "Andhra Pradesh"], ["Pooja Trivedi", "Ahmedabad", "Gujarat"],
  ["Manish Tiwari", "Bhopal", "Madhya Pradesh"], ["Ritu Barman", "Guwahati", "Assam"], ["Suresh Patil", "Nagpur", "Maharashtra"], ["Divya Krishnan", "Coimbatore", "Tamil Nadu"],
  ["Gaurav Bansal", "Chandigarh", "Chandigarh"], ["Shalini Verma", "Kanpur", "Uttar Pradesh"], ["Mohit Saxena", "Noida", "Uttar Pradesh"], ["Lalita Choudhary", "Jodhpur", "Rajasthan"],
  ["Abhishek Jha", "Patna", "Bihar"], ["Zoya Ansari", "Aligarh", "Uttar Pradesh"], ["Nikhil Kulkarni", "Nashik", "Maharashtra"], ["Bhavna Shah", "Surat", "Gujarat"],
  ["Sourav Mukherjee", "Siliguri", "West Bengal"], ["Ramya Hegde", "Mangaluru", "Karnataka"], ["Deepika Rawat", "Dehradun", "Uttarakhand"], ["Yusuf Khan", "Bhopal", "Madhya Pradesh"],
  ["Tarun Malhotra", "Amritsar", "Punjab"], ["Kiran Rao", "Mysuru", "Karnataka"], ["Prakash Sahoo", "Bhubaneswar", "Odisha"], ["Aditi Joshi", "Indore", "Madhya Pradesh"],
  ["Varun Kapoor", "Faridabad", "Haryana"], ["Swati Pillai", "Thiruvananthapuram", "Kerala"], ["Hemant Solanki", "Rajkot", "Gujarat"], ["Nandini Das", "Agartala", "Tripura"],
];

export const FOREIGN: [name: string, nationality: string, phone: string][] = [
  ["Anna Becker", "German", "+4915100000001"],
  ["Lucas Moreau", "French", "+33600000002"],
];

export const COMPANIES = ["Aravalli Textiles Demo Pvt Ltd", "Marudhar Tours Demo", "Pinkcity Software Demo Pvt Ltd"];

export const MENU: [category: string, name: string, description: string, rupees: number, diet: Diet][] = [
  ["Breakfast", "Poha", "With peanuts and lemon", 140, "veg"], ["Breakfast", "Aloo paratha", "Two pieces, curd and pickle", 180, "veg"], ["Breakfast", "Masala omelette", "Three eggs, toast", 170, "egg"],
  ["Breakfast", "Idli sambar", "Three pieces", 160, "veg"], ["Breakfast", "Pyaaz kachori", "Two pieces, two chutneys", 120, "veg"],
  ["Snacks", "Paneer pakora", "Eight pieces", 240, "veg"], ["Snacks", "Veg grilled sandwich", "With chips", 190, "veg"], ["Snacks", "Chicken tikka", "Eight pieces, mint chutney", 380, "non_veg"],
  ["Snacks", "French fries", "", 160, "veg"], ["Snacks", "Tomato soup", "", 150, "veg"],
  ["Main course", "Dal baati churma", "House special", 360, "veg"], ["Main course", "Gatte ki sabzi", "", 280, "veg"], ["Main course", "Paneer butter masala", "", 340, "veg"],
  ["Main course", "Laal maas", "Rajasthani mutton curry, hot", 520, "non_veg"], ["Main course", "Dal makhani", "", 290, "veg"], ["Main course", "Egg curry", "", 260, "egg"],
  ["Breads and rice", "Butter naan", "", 60, "veg"], ["Breads and rice", "Bajra roti", "", 45, "veg"], ["Breads and rice", "Jeera rice", "", 180, "veg"], ["Breads and rice", "Veg biryani", "With raita", 320, "veg"],
  ["Drinks and sweets", "Masala chai", "", 60, "veg"], ["Drinks and sweets", "Filter coffee", "", 90, "veg"], ["Drinks and sweets", "Sweet lassi", "", 120, "veg"], ["Drinks and sweets", "Ghevar", "One piece", 180, "veg"],
];
