export interface EngineerRecord {
  Engineer_ID: string;
  Full_Name: string;
  City: string;
  State: string;
  Phone: string;
  Email: string;
  Rank_Rating: number;
  Experience_Years: number;
  Specialization: string;
  Notable_Work: string;
}

export const DEFAULT_ENGINEERS_CSV = `Engineer_ID,Full_Name,City,State,Phone,Email,Rank_Rating,Experience_Years,Specialization,Notable_Work
CE-101,Rohan Kulkarni,Bengaluru,Karnataka,+91-9845011201,rohan.kulkarni@example.com,4.9,14,Structural Design,Metro Rail Viaduct & High-Rise Towers
CE-102,Ananya Deshmukh,Pune,Maharashtra,+91-9822011202,ananya.deshmukh@example.com,4.8,11,Highway & Bridge Engineering,Six-Lane Expressway & Flyover Interchange
CE-103,Vikramaditya Rao,Hyderabad,Telangana,+91-9848011203,vikram.rao@example.com,4.7,16,Geotechnical & Foundations,Deep Pile Foundations for IT Park
CE-104,Sneha Patil,Kalaburagi,Karnataka,+91-9448011204,sneha.patil@example.com,4.6,9,Water Resources & Irrigation,Canal Lining & Municipal Water Supply Network
CE-105,Karthik Subramanian,Chennai,Tamil Nadu,+91-9840011205,karthik.s@example.com,4.9,18,Coastal & Port Infrastructure,Breakwater & Container Terminal Berth
CE-106,Meera Joshi,Ahmedabad,Gujarat,+91-9825011206,meera.joshi@example.com,4.5,7,Quantity Surveying & Estimation,BOQ & Cost Control for Industrial Township
CE-107,Arjun Nair,Kochi,Kerala,+91-9847011207,arjun.nair@example.com,4.7,12,Environmental Engineering,Sewage Treatment Plant & Drainage System
CE-108,Priya Sharma,New Delhi,Delhi,+91-9811011208,priya.sharma@example.com,4.8,15,Urban Transport & Planning,Smart City Road Corridor & Pedestrian Plaza
CE-109,Siddharth Verma,Mumbai,Maharashtra,+91-9820011209,siddharth.verma@example.com,4.6,10,Construction Management,Commercial Skyscraper Execution & QA/QC
CE-110,Divya Hegde,Mysuru,Karnataka,+91-9449011210,divya.hegde@example.com,4.8,13,Sustainable Green Buildings,LEED-Certified Campus & Rainwater Harvesting`;

export const INITIAL_ENGINEERS: EngineerRecord[] = [
  {
    Engineer_ID: 'CE-101',
    Full_Name: 'Rohan Kulkarni',
    City: 'Bengaluru',
    State: 'Karnataka',
    Phone: '+91-9845011201',
    Email: 'rohan.kulkarni@example.com',
    Rank_Rating: 4.9,
    Experience_Years: 14,
    Specialization: 'Structural Design',
    Notable_Work: 'Metro Rail Viaduct & High-Rise Towers',
  },
  {
    Engineer_ID: 'CE-102',
    Full_Name: 'Ananya Deshmukh',
    City: 'Pune',
    State: 'Maharashtra',
    Phone: '+91-9822011202',
    Email: 'ananya.deshmukh@example.com',
    Rank_Rating: 4.8,
    Experience_Years: 11,
    Specialization: 'Highway & Bridge Engineering',
    Notable_Work: 'Six-Lane Expressway & Flyover Interchange',
  },
  {
    Engineer_ID: 'CE-103',
    Full_Name: 'Vikramaditya Rao',
    City: 'Hyderabad',
    State: 'Telangana',
    Phone: '+91-9848011203',
    Email: 'vikram.rao@example.com',
    Rank_Rating: 4.7,
    Experience_Years: 16,
    Specialization: 'Geotechnical & Foundations',
    Notable_Work: 'Deep Pile Foundations for IT Park',
  },
  {
    Engineer_ID: 'CE-104',
    Full_Name: 'Sneha Patil',
    City: 'Kalaburagi',
    State: 'Karnataka',
    Phone: '+91-9448011204',
    Email: 'sneha.patil@example.com',
    Rank_Rating: 4.6,
    Experience_Years: 9,
    Specialization: 'Water Resources & Irrigation',
    Notable_Work: 'Canal Lining & Municipal Water Supply Network',
  },
  {
    Engineer_ID: 'CE-105',
    Full_Name: 'Karthik Subramanian',
    City: 'Chennai',
    State: 'Tamil Nadu',
    Phone: '+91-9840011205',
    Email: 'karthik.s@example.com',
    Rank_Rating: 4.9,
    Experience_Years: 18,
    Specialization: 'Coastal & Port Infrastructure',
    Notable_Work: 'Breakwater & Container Terminal Berth',
  },
  {
    Engineer_ID: 'CE-106',
    Full_Name: 'Meera Joshi',
    City: 'Ahmedabad',
    State: 'Gujarat',
    Phone: '+91-9825011206',
    Email: 'meera.joshi@example.com',
    Rank_Rating: 4.5,
    Experience_Years: 7,
    Specialization: 'Quantity Surveying & Estimation',
    Notable_Work: 'BOQ & Cost Control for Industrial Township',
  },
  {
    Engineer_ID: 'CE-107',
    Full_Name: 'Arjun Nair',
    City: 'Kochi',
    State: 'Kerala',
    Phone: '+91-9847011207',
    Email: 'arjun.nair@example.com',
    Rank_Rating: 4.7,
    Experience_Years: 12,
    Specialization: 'Environmental Engineering',
    Notable_Work: 'Sewage Treatment Plant & Drainage System',
  },
  {
    Engineer_ID: 'CE-108',
    Full_Name: 'Priya Sharma',
    City: 'New Delhi',
    State: 'Delhi',
    Phone: '+91-9811011208',
    Email: 'priya.sharma@example.com',
    Rank_Rating: 4.8,
    Experience_Years: 15,
    Specialization: 'Urban Transport & Planning',
    Notable_Work: 'Smart City Road Corridor & Pedestrian Plaza',
  },
  {
    Engineer_ID: 'CE-109',
    Full_Name: 'Siddharth Verma',
    City: 'Mumbai',
    State: 'Maharashtra',
    Phone: '+91-9820011209',
    Email: 'siddharth.verma@example.com',
    Rank_Rating: 4.6,
    Experience_Years: 10,
    Specialization: 'Construction Management',
    Notable_Work: 'Commercial Skyscraper Execution & QA/QC',
  },
  {
    Engineer_ID: 'CE-110',
    Full_Name: 'Divya Hegde',
    City: 'Mysuru',
    State: 'Karnataka',
    Phone: '+91-9449011210',
    Email: 'divya.hegde@example.com',
    Rank_Rating: 4.8,
    Experience_Years: 13,
    Specialization: 'Sustainable Green Buildings',
    Notable_Work: 'LEED-Certified Campus & Rainwater Harvesting',
  },
];
